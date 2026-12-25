import "server-only";
import { and, asc, eq, isNull, ne, sql } from "drizzle-orm";
import type { z } from "zod";
import { priceOf, titleOf, visibleLines, type DraftContent, type DraftLine } from "@/lib/draft";
import type { saveDraftInput } from "@/lib/schemas";
import { getDb, write, type Db } from "./db";
import { notFound } from "./errors";
import { getJob, type Job } from "./jobs";
import { deletePhotoFiles } from "./photos";
import { businesses, extras, extraVersions, jobs, photos } from "./schema";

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
function versionFields(content: DraftContent, fallback: DraftContent["money"] & object) {
  const money = content.money ?? fallback;
  const price = priceOf({ ...content, money });
  return {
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

/** Safe to repeat: the same or an older `rev` changes nothing. */
export function saveDraft(businessId: string, input: SaveDraft) {
  return write((tx) => {
    const job = getJob(businessId, input.jobId, tx);
    const { taxMode, taxName, taxRateMilliPct } = tx.select().from(businesses).where(eq(businesses.id, businessId)).get()!;
    const fields = versionFields(input.content, { currency: job.currency, taxMode, taxName, taxRateMilliPct });
    checkVersionId(tx, input.versionId, input.extraId);

    if (!tx.select().from(extras).where(eq(extras.id, input.extraId)).get()) {
      const number = takeNumber(tx, job);
      tx.insert(extras).values({ id: input.extraId, businessId, jobId: job.id, number, rev: input.rev }).run();
      tx.insert(extraVersions).values({ id: input.versionId, extraId: input.extraId, number: 1, ...fields }).run();
      return { number, versionId: input.versionId };
    }

    const extra = getExtra(businessId, input.extraId, tx);
    const latest = versionsOf(tx, extra.id).at(-1)!;
    if (input.rev <= extra.rev) return { number: extra.number, versionId: latest.id };

    // Two phones can each have started this draft. The server's id wins, and the phone is told.
    tx.update(extraVersions).set(fields).where(eq(extraVersions.id, latest.id)).run();
    const number = extra.jobId === job.id ? extra.number : takeNumber(tx, job);
    tx.update(extras).set({ rev: input.rev, jobId: job.id, number }).where(eq(extras.id, extra.id)).run();
    return { number, versionId: latest.id };
  });
}

/** Deletes an extra no client has ever been shown. Deleting one that isn't there is fine: the first reply may have been lost. */
export function discardDraft(businessId: string, extraId: string) {
  const files = write((tx) => {
    const extra = tx.select().from(extras).where(and(eq(extras.id, extraId), eq(extras.businessId, businessId))).get();
    if (!extra) return [];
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

export function extraView(extra: Extra, versions: Version[]) {
  const latest = versions.at(-1)!;
  const approved = versions.find((v) => v.id === extra.currentApprovedVersionId);
  const content = contentOf(latest);
  return {
    id: extra.id,
    jobId: extra.jobId,
    number: extra.number,
    rev: extra.rev,
    billedMinor: extra.billedMinor,
    ownRisk: extra.riskStartedAt ? { startedAt: extra.riskStartedAt, decidedBy: extra.riskDecidedBy ?? "" } : null,
    latest: {
      id: latest.id,
      number: latest.number,
      status: latest.status,
      cancels: latest.cancels,
      title: titleOf(content),
      totalMinor: latest.totalMinor,
      content,
    },
    approved: approved ? { number: approved.number, totalMinor: approved.totalMinor, addedDays: approved.addedDays } : null,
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
  return [...byExtra.values()].map(({ extra, versions }) => extraView(extra, versions));
}
