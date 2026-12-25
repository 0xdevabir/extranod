import "server-only";
import { and, asc, eq, isNull, ne, sql } from "drizzle-orm";
import type { z } from "zod";
import { canonicalJson } from "@/lib/canonical";
import { approvedView, priceOf, titleOf, visibleLines, type DraftContent, type DraftLine } from "@/lib/draft";
import type { saveDraftInput } from "@/lib/schemas";
import type { Decision } from "@/lib/types";
import { getDb, write, type Db } from "./db";
import { AppError, notFound } from "./errors";
import { addEvent } from "./events";
import { getJob, nowIso, type Job } from "./jobs";
import { deletePhotoFiles } from "./photos";
import { approvalLinks, businesses, decisions, extras, extraVersions, jobs, photos, questions } from "./schema";

export type Extra = typeof extras.$inferSelect;
export type Version = typeof extraVersions.$inferSelect;
export type SaveDraft = z.output<typeof saveDraftInput>;

/** Someone else's extra looks exactly like a missing one. */
export function getExtra(businessId: string, id: string, tx: Db = getDb()): Extra {
  const extra = tx.select().from(extras).where(and(eq(extras.id, id), eq(extras.businessId, businessId))).get();
  if (!extra) throw notFound();
  return extra;
}

export const versionsOf = (tx: Db, extraId: string): Version[] =>
  tx.select().from(extraVersions).where(eq(extraVersions.extraId, extraId)).orderBy(asc(extraVersions.number)).all();

/** The price is always worked out here. A total sent by a phone is never trusted. */
export function versionFields(content: DraftContent, fallback: DraftContent["money"] & object, cancels = false) {
  const money = content.money ?? fallback;
  if (cancels && (content.lines.length || content.addedDays)) {
    throw new AppError(422, "cancel_empty", "A cancelled extra can't have a price or days.");
  }
  const price = priceOf({ ...content, money });
  return {
    cancels,
    description: content.description,
    reason: content.reason,
    addedDays: content.addedDays,
    currency: money.currency,
    taxMode: money.taxMode,
    taxName: money.taxName,
    taxRateMilliPct: money.taxRateMilliPct,
    linesJson: JSON.stringify(price ? visibleLines(content.lines, price) : []),
    internalJson: JSON.stringify(content.lines),
    photoIdsJson: JSON.stringify(content.photoIds),
    netMinor: price?.netMinor ?? 0,
    taxMinor: price?.taxMinor ?? 0,
    totalMinor: price?.totalMinor ?? 0,
  };
}

/** The contractor's own view of a version, with cost and markup. Never send this to a client. */
export function contentOf(version: Version): DraftContent {
  const { description, reason, addedDays, currency, taxMode, taxName, taxRateMilliPct } = version;
  return {
    description,
    reason,
    addedDays,
    money: { currency, taxMode, taxName, taxRateMilliPct },
    lines: JSON.parse(version.internalJson) as DraftLine[],
    photoIds: JSON.parse(version.photoIdsJson) as string[],
  };
}

function takeNumber(tx: Db, job: Job): number {
  tx.update(jobs).set({ nextExtraNo: job.nextExtraNo + 1 }).where(eq(jobs.id, job.id)).run();
  return job.nextExtraNo;
}

/** A version id that belongs to another extra is treated as unknown to this one. */
function checkVersionId(tx: Db, versionId: string, extraId: string): void {
  const clash = tx.select().from(extraVersions).where(and(eq(extraVersions.id, versionId), ne(extraVersions.extraId, extraId))).get();
  if (clash) throw notFound();
}

export function insertVersion(tx: Db, extra: Extra, id: string, number: number, fields: ReturnType<typeof versionFields>): void {
  tx.insert(extraVersions).values({ id, extraId: extra.id, number, ...fields }).run();
  if (number === 1) return;
  // The history keeps who decided to start before a signature. The new version starts clean.
  const riskIsOver = extra.currentApprovedVersionId !== null && extra.riskStartedAt !== null;
  if (riskIsOver) tx.update(extras).set({ riskStartedAt: null, riskDecidedBy: null }).where(eq(extras.id, extra.id)).run();
  addEvent(tx, extra.id, "new_version", { version: number });
}

/**
 * A newer version takes over. A signed approval stays in force until the newer one is signed too.
 * Links to a version nobody answered stop working. A client's copy of one they did answer stays open.
 */
export function retire(tx: Db, version: Version): void {
  if (version.status === "sent") {
    tx.update(approvalLinks)
      .set({ revokedAt: new Date().toISOString() })
      .where(and(eq(approvalLinks.versionId, version.id), isNull(approvalLinks.revokedAt)))
      .run();
  }
  if (version.status !== "approved") tx.update(extraVersions).set({ status: "superseded" }).where(eq(extraVersions.id, version.id)).run();
}

const pickFields = (version: Version, fields: ReturnType<typeof versionFields>) =>
  Object.fromEntries((Object.keys(fields) as (keyof typeof fields)[]).map((key) => [key, version[key]]));

/** Safe to repeat: the same or an older `rev` changes nothing. */
export function saveDraft(businessId: string, input: SaveDraft) {
  return write((tx) => {
    const job = getJob(businessId, input.jobId, tx);
    const { taxMode, taxName, taxRateMilliPct } = tx.select().from(businesses).where(eq(businesses.id, businessId)).get()!;
    const fields = versionFields(input.content, { currency: job.currency, taxMode, taxName, taxRateMilliPct }, input.cancels);
    checkVersionId(tx, input.versionId, input.extraId);

    const nothingToCancel = () =>
      new AppError(409, "nothing_to_cancel", "The client hasn't signed this extra, so there is nothing to cancel. Delete the draft instead.");
    if (!tx.select().from(extras).where(eq(extras.id, input.extraId)).get()) {
      if (input.cancels) throw nothingToCancel();
      const number = takeNumber(tx, job);
      tx.insert(extras).values({ id: input.extraId, businessId, jobId: job.id, number, rev: input.rev }).run();
      tx.insert(extraVersions).values({ id: input.versionId, extraId: input.extraId, number: 1, ...fields }).run();
      return { number, versionId: input.versionId };
    }

    const extra = getExtra(businessId, input.extraId, tx);
    const versions = versionsOf(tx, extra.id);
    const latest = versions.at(-1)!;
    if (input.rev === extra.rev && !latest.lockedAt && canonicalJson(fields) !== canonicalJson(pickFields(latest, fields))) {
      throw new AppError(409, "changed", "This extra was also changed on another phone. Change anything here to keep what this phone has.");
    }
    if (input.rev <= extra.rev) return { number: extra.number, versionId: latest.id };
    if (input.cancels && !extra.currentApprovedVersionId) throw nothingToCancel();

    if (latest.lockedAt) {
      if (versions.some((v) => v.id === input.versionId)) {
        throw new AppError(409, "locked", "The client has already been shown this version, so it can't change. Open the extra and make a new version.");
      }
      if (extra.jobId !== job.id) throw new AppError(409, "job_fixed", "A client has been shown this extra, so it stays on its job.");
      retire(tx, latest);
      insertVersion(tx, extra, input.versionId, latest.number + 1, fields);
      tx.update(extras).set({ rev: input.rev }).where(eq(extras.id, extra.id)).run();
      return { number: extra.number, versionId: input.versionId };
    }

    // Two phones can each have started this draft. The server's id wins, and the phone is told.
    if (versions.length > 1 && extra.jobId !== job.id) {
      throw new AppError(409, "job_fixed", "A client has been shown this extra, so it stays on its job.");
    }
    tx.update(extraVersions).set(fields).where(eq(extraVersions.id, latest.id)).run();
    const number = extra.jobId === job.id ? extra.number : takeNumber(tx, job);
    tx.update(extras).set({ rev: input.rev, jobId: job.id, number }).where(eq(extras.id, extra.id)).run();
    return { number, versionId: latest.id };
  });
}

/**
 * Deletes a draft. If a client was shown an earlier version, that one stays and becomes the newest again.
 * Deleting one that isn't there is fine: the first reply may have been lost.
 */
export function discardDraft(businessId: string, extraId: string) {
  const files = write((tx) => {
    const extra = tx.select().from(extras).where(and(eq(extras.id, extraId), eq(extras.businessId, businessId))).get();
    if (!extra) return [];
    const versions = versionsOf(tx, extraId);
    if (versions.at(-1)!.lockedAt) return [];
    const earlier = versions.at(-2);
    if (earlier) {
      tx.delete(extraVersions).where(eq(extraVersions.id, versions.at(-1)!.id)).run();
      const decided = tx.select().from(decisions).where(eq(decisions.versionId, earlier.id)).get();
      if (earlier.status !== "approved") {
        tx.update(extraVersions).set({ status: decided?.decision ?? "sent" }).where(eq(extraVersions.id, earlier.id)).run();
      }
      return [];
    }
    if (extra.riskStartedAt) throw new AppError(409, "started", "Work on this extra started without approval, so it stays in the list.");
    const mine = tx.select({ id: photos.id }).from(photos).where(eq(photos.extraId, extraId)).all();
    tx.delete(photos).where(eq(photos.extraId, extraId)).run();
    tx.delete(extraVersions).where(eq(extraVersions.extraId, extraId)).run();
    tx.delete(extras).where(eq(extras.id, extraId)).run();
    // Give the number back if it was the last one, so the client doesn't ask where Extra 4 went.
    tx.update(jobs)
      .set({ nextExtraNo: extra.number })
      .where(and(eq(jobs.id, extra.jobId), eq(jobs.nextExtraNo, extra.number + 1)))
      .run();
    return mine;
  });
  for (const photo of files) deletePhotoFiles(businessId, photo.id);
  return { discarded: true };
}

/** Work began without a signature. Records who decided it, once. The plate stays red until the client signs. */
export function startAtOwnRisk(businessId: string, id: string, decidedBy: string) {
  return write((tx) => {
    const extra = getExtra(businessId, id, tx);
    const latest = versionsOf(tx, id).at(-1)!;
    if (latest.status === "approved") throw new AppError(409, "approved", "The client has signed this, so nothing is at risk.");
    if (latest.cancels) throw new AppError(409, "cancelling", "This version cancels the extra, so there is no work to start.");
    if (extra.riskStartedAt) throw new AppError(409, "already_started", `It is already recorded that ${extra.riskDecidedBy} decided to start.`);
    tx.update(extras).set({ riskStartedAt: nowIso(), riskDecidedBy: decidedBy }).where(eq(extras.id, id)).run();
    addEvent(tx, id, "risk", { by: decidedBy, version: latest.number });
    return { started: true };
  });
}

export function markOpened(businessId: string, id: string) {
  return write((tx) => {
    getExtra(businessId, id, tx);
    tx.update(extras).set({ unseenAnswer: false }).where(eq(extras.id, id)).run();
    return { opened: true };
  });
}

type Asked = { link: LinkRow | undefined; openQuestions: number; answers: Map<string, { decision: Decision }> };
type LinkRow = typeof approvalLinks.$inferSelect;

export function extraView(extra: Extra, versions: Version[], { link, openQuestions, answers }: Asked) {
  const latest = versions.at(-1)!;
  const approved = versions.find((v) => v.id === extra.currentApprovedVersionId);
  const answered = versions.findLast((v) => answers.has(v.id));
  const content = contentOf(latest);
  return {
    id: extra.id,
    createdAt: extra.createdAt,
    jobId: extra.jobId,
    number: extra.number,
    rev: extra.rev,
    billedMinor: extra.billedMinor,
    // Once signed there is no risk left; the history still says who started early.
    ownRisk: extra.riskStartedAt && latest.status !== "approved" ? { startedAt: extra.riskStartedAt, decidedBy: extra.riskDecidedBy ?? "" } : null,
    latest: {
      id: latest.id,
      number: latest.number,
      status: latest.status,
      cancels: latest.cancels,
      title: titleOf(content),
      totalMinor: latest.totalMinor,
      content,
    },
    /** How the newest version's link is doing. */
    link: link
      ? { sentAt: link.createdAt, seenAt: link.firstSeenAt, expiresAt: link.viewUntil ?? link.expiresAt, off: link.revokedAt !== null }
      : null,
    openQuestions,
    unseenAnswer: extra.unseenAnswer,
    /** The newest version the client answered. A change can already be waiting on top of it. */
    answered: answered ? { number: answered.number, title: titleOf(contentOf(answered)), decision: answers.get(answered.id)!.decision } : null,
    /** What a change starts from when the newest version only cancels. */
    approvedContent: latest.cancels && approved && !approved.cancels ? contentOf(approved) : null,
    /** The signed version in force. Until a newer one is signed, this is the only price that counts. */
    approved: approved ? approvedView(approved.number, contentOf(approved), approved) : null,
  };
}
export type ExtraView = ReturnType<typeof extraView>;

/** Every extra on the jobs still being worked on, newest first. */
export function listExtras(businessId: string, jobId?: string): ExtraView[] {
  const rows = getDb()
    .select({ extra: extras, version: extraVersions })
    .from(extras)
    .innerJoin(jobs, eq(jobs.id, extras.jobId))
    .innerJoin(extraVersions, eq(extraVersions.extraId, extras.id))
    .where(and(eq(extras.businessId, businessId), jobId ? eq(extras.jobId, jobId) : isNull(jobs.archivedAt)))
    .orderBy(sql`${extras.createdAt} desc`, asc(extraVersions.number))
    .all();
  const byExtra = new Map<string, { extra: Extra; versions: Version[] }>();
  for (const { extra, version } of rows) {
    const entry = byExtra.get(extra.id) ?? { extra, versions: [] };
    entry.versions.push(version);
    byExtra.set(extra.id, entry);
  }

  const mine = <T extends { versionId: string }>(all: T[]) => new Map(all.map((row) => [row.versionId, row]));
  const links = mine(
    getDb()
      .select({ link: approvalLinks })
      .from(approvalLinks)
      .innerJoin(extraVersions, eq(extraVersions.id, approvalLinks.versionId))
      .innerJoin(extras, eq(extras.id, extraVersions.extraId))
      .where(eq(extras.businessId, businessId))
      .orderBy(asc(approvalLinks.createdAt), sql`${approvalLinks}.rowid`)
      .all()
      .map(({ link }) => link),
  );
  const asked = mine(
    getDb()
      .select({ versionId: questions.versionId, n: sql<number>`count(*)` })
      .from(questions)
      .innerJoin(extraVersions, eq(extraVersions.id, questions.versionId))
      .innerJoin(extras, eq(extras.id, extraVersions.extraId))
      .where(and(eq(extras.businessId, businessId), isNull(questions.answer), eq(extraVersions.status, "sent")))
      .groupBy(questions.versionId)
      .all(),
  );
  const answers = mine(
    getDb()
      .select({ versionId: decisions.versionId, decision: decisions.decision })
      .from(decisions)
      .innerJoin(extraVersions, eq(extraVersions.id, decisions.versionId))
      .innerJoin(extras, eq(extras.id, extraVersions.extraId))
      .where(eq(extras.businessId, businessId))
      .all(),
  );
  return [...byExtra.values()].map(({ extra, versions }) => {
    const { id } = versions.at(-1)!;
    return extraView(extra, versions, { link: links.get(id), openQuestions: asked.get(id)?.n ?? 0, answers });
  });
}
