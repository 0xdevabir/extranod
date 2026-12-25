import "server-only";
import crypto from "node:crypto";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { z } from "zod";
import { notReady } from "@/lib/draft";
import type { linkDecideInput } from "@/lib/schemas";
import { sha256 } from "./auth";
import { getDb, write, type Db } from "./db";
import { appSecret, appUrl } from "./env";
import { AppError, notFound } from "./errors";
import { addEvent } from "./events";
import { contentOf, getExtra, versionsOf, type Extra, type Version } from "./extras";
import { getJob, nowIso, type Job } from "./jobs";
import { photoResponse } from "./photos";
import { approvedJobTotal, aroundOf, COPY_DAYS, daysFromNow, decisionOf, decisionView, lockVersion, recordOf, storeDecision, type DecisionRow } from "./records";
import { approvalLinks, businesses, extras, extraVersions, jobs, questions, versionPhotos } from "./schema";

export type LinkRow = typeof approvalLinks.$inferSelect;
export type Question = typeof questions.$inferSelect;
export const MAX_QUESTIONS = 20;

const tokenFor = (id: string, nonce: string) =>
  crypto.createHmac("sha256", appSecret()).update(`approval-link:v1:${id}:${nonce}`).digest("base64url");

/** An undecided link works until it expires. After an answer it opens the client's copy for longer. */
export const linkWorks = (link: LinkRow, now = nowIso()) => !link.revokedAt && (link.viewUntil ?? link.expiresAt) > now;

/** The address of a link, worked out again from the secret. Null if it is off, or the secret has changed since. */
export function linkUrl(link: LinkRow | undefined): string | null {
  if (!link || !linkWorks(link)) return null;
  const token = tokenFor(link.id, link.nonce);
  return sha256(token) === link.tokenHash ? `${appUrl()}/a/${token}` : null;
}

export const newestLink = (tx: Db, versionId: string): LinkRow | undefined =>
  tx.select().from(approvalLinks).where(eq(approvalLinks.versionId, versionId)).orderBy(desc(approvalLinks.createdAt), sql`rowid desc`).get();

function revoke(tx: Db, versionId: string): void {
  tx.update(approvalLinks).set({ revokedAt: nowIso() }).where(and(eq(approvalLinks.versionId, versionId), sql`${approvalLinks.revokedAt} is null`)).run();
}

/** Locks the version the client will read and gives its link. Asking again gives the same link while it still works. */
export function createLink(businessId: string, versionId: string, rev: number) {
  return write((tx) => {
    const found = tx.select().from(extraVersions).where(eq(extraVersions.id, versionId)).get();
    if (!found) throw notFound();
    const extra = getExtra(businessId, found.extraId, tx);
    const job = getJob(businessId, extra.jobId, tx);
    const latest = versionsOf(tx, extra.id).at(-1)!;
    let version = found;

    if (version.status === "draft") {
      if (extra.rev !== rev) throw new AppError(409, "changed", "This extra was changed on another phone. Open it again before you send it.");
      const problem = notReady(contentOf(version), job.id, version.cancels);
      if (problem) throw new AppError(422, "not_ready", problem);
      version = lockVersion(tx, extra, version.id, aroundOf(tx, job));
    } else if (version.status === "superseded" || (version.status === "sent" && version.id !== latest.id)) {
      throw new AppError(409, "replaced", "A newer version has taken this one's place. Send that one.");
    }

    const link = newestLink(tx, version.id);
    const url = linkUrl(link);
    if (link && url) return { id: link.id, url };

    revoke(tx, version.id);
    const id = crypto.randomUUID();
    const nonce = crypto.randomBytes(16).toString("base64url");
    const token = tokenFor(id, nonce);
    const { linkDays } = tx.select().from(businesses).where(eq(businesses.id, businessId)).get()!;
    const made = tx
      .insert(approvalLinks)
      .values({
        id, versionId: version.id, nonce, tokenHash: sha256(token), createdAt: nowIso(), expiresAt: daysFromNow(linkDays),
        viewUntil: version.status === "sent" ? null : daysFromNow(COPY_DAYS),
      })
      .returning()
      .get();
    addEvent(tx, extra.id, "sent", { version: version.number, until: made.viewUntil ?? made.expiresAt });
    return { id, url: `${appUrl()}/a/${token}` };
  });
}

export function turnOffLink(businessId: string, id: string) {
  return write((tx) => {
    const link = tx.select().from(approvalLinks).where(eq(approvalLinks.id, id)).get();
    if (!link) throw notFound();
    const version = tx.select().from(extraVersions).where(eq(extraVersions.id, link.versionId)).get()!;
    const extra = getExtra(businessId, version.extraId, tx);
    if (!link.revokedAt) {
      revoke(tx, version.id);
      addEvent(tx, extra.id, "link_off", { version: version.number });
    }
    return { off: true };
  });
}

type Opened = { link: LinkRow; version: Version; extra: Extra; job: Job };
export type OpenedLink = { state: "unknown" } | { state: "off"; businessName: string } | ({ state: "live" } & Opened);

/** Reading a link changes nothing, so a message app fetching a preview leaves no trace. */
export function openLink(token: string, tx: Db = getDb()): OpenedLink {
  if (!/^[\w-]{43}$/.test(token)) return { state: "unknown" };
  const row = tx
    .select({ link: approvalLinks, version: extraVersions, extra: extras, job: jobs })
    .from(approvalLinks)
    .innerJoin(extraVersions, eq(extraVersions.id, approvalLinks.versionId))
    .innerJoin(extras, eq(extras.id, extraVersions.extraId))
    .innerJoin(jobs, eq(jobs.id, extras.jobId))
    .where(eq(approvalLinks.tokenHash, sha256(token)))
    .get();
  if (!row) return { state: "unknown" };
  if (linkWorks(row.link)) return { state: "live", ...row };
  return { state: "off", businessName: tx.select().from(businesses).where(eq(businesses.id, row.job.businessId)).get()!.name };
}

function mustOpen(tx: Db, token: string): Opened {
  const opened = openLink(token, tx);
  if (opened.state === "unknown") throw notFound();
  if (opened.state === "off") throw new AppError(410, "link_off", `This link no longer works. Ask ${opened.businessName} for a new one.`);
  return opened;
}

/** What the job would cost with this extra in it, from what is signed right now. */
function totalWith(tx: Db, { version, job }: Opened): number {
  return approvedJobTotal(tx, job) + version.totalMinor - (recordOf(version).replaces?.totalMinor ?? 0);
}

/** Everything the client's page shows, and nothing else about the job or the business. */
export function clientPage(opened: Opened, viewerBusinessId: string | null = null) {
  const tx = getDb();
  const { link, version, extra, job } = opened;
  const decision = decisionOf(tx, version.id);
  const newer = extra.currentApprovedVersionId && extra.currentApprovedVersionId !== version.id
    ? tx.select().from(extraVersions).where(eq(extraVersions.id, extra.currentApprovedVersionId)).get()
    : undefined;
  return {
    record: recordOf(version),
    isOwner: isOwner(opened, viewerBusinessId),
    isDemo: tx.select().from(businesses).where(eq(businesses.id, job.businessId)).get()!.isDemo,
    contentHash: version.contentHash!,
    jobTotalMinor: approvedJobTotal(tx, job),
    totalWithMinor: totalWith(tx, opened),
    decision: decision ? decisionView(decision) : null,
    until: link.viewUntil,
    replacedBy: newer && newer.number > version.number ? newer.number : null,
    questions: questionsOf(tx, version.id).map(questionView),
  };
}

export const questionView = ({ id, body, askedAt, answer, answeredAt }: Question) => ({ id, body, askedAt, answer, answeredAt });
export type QuestionView = ReturnType<typeof questionView>;
export const questionsOf = (tx: Db, versionId: string): Question[] =>
  tx.select().from(questions).where(eq(questions.versionId, versionId)).orderBy(asc(questions.askedAt)).all();

export function linkPhoto(token: string, position: number, size: "full" | "thumb"): Response {
  const { version, job } = mustOpen(getDb(), token);
  const photo = getDb().select().from(versionPhotos).where(and(eq(versionPhotos.versionId, version.id), eq(versionPhotos.position, position))).get();
  if (!photo) throw notFound();
  return photoResponse(job.businessId, photo.photoId, size);
}

/** The contractor opening their own link isn't the client seeing it, and must not answer it either. */
const isOwner = (opened: Opened, viewerBusinessId: string | null) => opened.job.businessId === viewerBusinessId;

export function markSeen(token: string, viewerBusinessId: string | null) {
  return write((tx) => {
    const opened = mustOpen(tx, token);
    const { link, version, extra } = opened;
    if (link.firstSeenAt || link.viewUntil || isOwner(opened, viewerBusinessId)) return { seen: !!link.firstSeenAt };
    tx.update(approvalLinks).set({ firstSeenAt: nowIso() }).where(eq(approvalLinks.id, link.id)).run();
    addEvent(tx, extra.id, "seen", { version: version.number });
    return { seen: true };
  });
}

export function askQuestion(token: string, viewerBusinessId: string | null, { id, body }: { id: string; body: string }) {
  return write((tx) => {
    const opened = mustOpen(tx, token);
    const { link, version, extra } = opened;
    if (isOwner(opened, viewerBusinessId)) throw ownerError();
    const before = tx.select().from(questions).where(eq(questions.id, id)).get();
    if (before) {
      if (before.linkId !== link.id) throw notFound();
      return { asked: true };
    }
    if (version.status !== "sent") throw new AppError(409, "answered", "This has already been answered, so questions are closed. Call or write instead.");
    const count = tx.select({ n: sql<number>`count(*)` }).from(questions).where(eq(questions.linkId, link.id)).get()!.n;
    if (count >= MAX_QUESTIONS) throw new AppError(409, "questions_full", "That is as many questions as this page can hold. Call or write instead.");
    tx.insert(questions).values({ id, linkId: link.id, versionId: version.id, body, askedAt: nowIso() }).run();
    addEvent(tx, extra.id, "question", { version: version.number, body });
    return { asked: true };
  });
}

export function answerQuestion(businessId: string, id: string, answer: string) {
  return write((tx) => {
    const question = tx.select().from(questions).where(eq(questions.id, id)).get();
    if (!question) throw notFound();
    const version = tx.select().from(extraVersions).where(eq(extraVersions.id, question.versionId)).get()!;
    const extra = getExtra(businessId, version.extraId, tx);
    if (question.answer === answer) return { answered: true };
    if (question.answer !== null) throw new AppError(409, "answered", "This question already has an answer.");
    tx.update(questions).set({ answer, answeredAt: nowIso() }).where(eq(questions.id, id)).run();
    addEvent(tx, extra.id, "answer", { version: version.number, body: answer });
    return { answered: true };
  });
}

const ownerError = () =>
  new AppError(403, "owner", "You are signed in as the contractor, so you can't answer for your client. Open the extra in ExtraNod and choose Get signature.");

export type LinkDecision = { outcome: "saved" | "already_answered"; decision: DecisionRow["decision"] };

/** The first answer counts. Sending it again gives the stored one back. */
export function decideByLink(token: string, viewerBusinessId: string | null, input: z.output<typeof linkDecideInput>): LinkDecision {
  return write((tx) => {
    const opened = mustOpen(tx, token);
    const { version, extra } = opened;
    if (isOwner(opened, viewerBusinessId)) throw ownerError();
    const before = decisionOf(tx, version.id);
    if (before) {
      const same = before.deviceAt === input.deviceAt && before.decision === input.decision && before.method === "link";
      return { outcome: same ? "saved" : "already_answered", decision: before.decision };
    }
    if (version.status !== "sent") throw new AppError(410, "link_off", "This link no longer works. Ask for a new one.");
    if (version.contentHash !== input.contentHash) throw new AppError(409, "changed", "This page is out of date. Reload it and read it again.");
    const total = totalWith(tx, opened);
    if (total !== input.shownJobTotalMinor) {
      throw new AppError(409, "job_total", "The job total has changed. Please check it and approve again.");
    }
    storeDecision(tx, extra, version, {
      decision: input.decision,
      declineReason: input.declineReason,
      signerName: input.signerName,
      signature: input.signature,
      method: "link",
      shownJobTotalMinor: total,
      deviceAt: input.deviceAt,
    });
    return { outcome: "saved", decision: input.decision };
  });
}
