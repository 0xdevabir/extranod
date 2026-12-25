import "server-only";
import { and, desc, eq, isNotNull, isNull } from "drizzle-orm";
import type { JobInput, JobPatch } from "@/lib/schemas";
import { getDb, write, type Db } from "./db";
import { AppError, notFound } from "./errors";
import { businesses, extras, jobs } from "./schema";

export type Job = typeof jobs.$inferSelect;

export const nowIso = () => new Date().toISOString();

/** Someone else's job looks exactly like a missing one. */
export function getJob(businessId: string, id: string, tx: Db = getDb()): Job {
  const job = tx.select().from(jobs).where(and(eq(jobs.id, id), eq(jobs.businessId, businessId))).get();
  if (!job) throw notFound();
  return job;
}

export function listJobs(businessId: string, { archived = false } = {}): Job[] {
  return getDb()
    .select()
    .from(jobs)
    .where(archived ? eq(jobs.businessId, businessId) : and(eq(jobs.businessId, businessId), isNull(jobs.archivedAt)))
    .orderBy(desc(jobs.lastUsedAt))
    .all();
}

export function createJob(businessId: string, input: JobInput): Job {
  return write((tx) => {
    const existing = tx.select().from(jobs).where(eq(jobs.id, input.id)).get();
    if (existing) {
      // The same form sent twice makes one job.
      if (existing.businessId !== businessId) throw notFound();
      return existing;
    }
    const business = tx.select().from(businesses).where(eq(businesses.id, businessId)).get()!;
    return tx.insert(jobs).values({ ...input, businessId, currency: business.currency, lastUsedAt: nowIso() }).returning().get();
  });
}

export function updateJob(businessId: string, id: string, patch: JobPatch): Job {
  return write((tx) => {
    const job = getJob(businessId, id, tx);
    const { archived, used, ...fields } = patch;
    if (fields.originalMinor !== undefined && fields.originalMinor !== job.originalMinor && hasSignedExtra(tx, id)) {
      throw new AppError(409, "price_locked", "A client has signed an extra on this job, so the agreed price can't change. Add an extra instead.");
    }
    return tx
      .update(jobs)
      .set({
        ...fields,
        ...(archived !== undefined && { archivedAt: archived ? (job.archivedAt ?? nowIso()) : null }),
        lastUsedAt: used ? nowIso() : job.lastUsedAt,
      })
      .where(eq(jobs.id, id))
      .returning()
      .get();
  });
}

export function hasSignedExtra(tx: Db, jobId: string): boolean {
  return !!tx.select().from(extras).where(and(eq(extras.jobId, jobId), isNotNull(extras.currentApprovedVersionId))).get();
}

export function jobView(job: Job) {
  const { id, name, clientName, address, currency, originalMinor, plannedFinish, lastUsedAt } = job;
  return { id, name, clientName, address, currency, originalMinor, plannedFinish, lastUsedAt };
}
export type JobView = ReturnType<typeof jobView>;
