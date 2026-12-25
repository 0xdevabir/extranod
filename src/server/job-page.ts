import "server-only";
import { jobTotals } from "@/lib/ledger";
import { listExtras, type ExtraView } from "./extras";
import { getJob, type Job } from "./jobs";

export const totalsFor = (job: Job, extras: ExtraView[]) =>
  jobTotals(job, extras.map(({ approved, latest, ownRisk, billedMinor }) => ({ approved, latest, ownRisk: ownRisk !== null, billedMinor })));

/** A job with its extras in the order they were numbered, and what they add up to. */
export function jobPage(businessId: string, id: string) {
  const job = getJob(businessId, id);
  const extras = listExtras(businessId, id).sort((a, b) => a.number - b.number);
  return { job, extras, totals: totalsFor(job, extras) };
}
export type JobPage = ReturnType<typeof jobPage>;
