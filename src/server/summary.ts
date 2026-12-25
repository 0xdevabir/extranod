import "server-only";
import { getDb } from "./db";
import { versionsOf, type Version } from "./extras";
import { jobPage } from "./job-page";
import { decisionOf, recordOf } from "./records";

/** Everything asked of the client on one job. Drafts nobody has seen are counted but left out. */
export function jobSummary(businessId: string, jobId: string) {
  const { job, extras, totals } = jobPage(businessId, jobId);
  const tx = getDb();
  const answered = (version: Version) => {
    const decision = decisionOf(tx, version.id);
    return {
      number: version.number,
      cancels: version.cancels,
      totalMinor: version.totalMinor,
      addedDays: version.addedDays,
      answer: decision ? { by: decision.signerName, at: decision.deviceAt } : null,
    };
  };
  const listed = extras.filter(({ latest, approved, ownRisk }) => latest.status !== "draft" || approved || ownRisk);
  return {
    job,
    totals,
    drafts: extras.length - listed.length,
    extras: listed.map(({ id, number, latest, approved, ownRisk }) => {
      const versions = versionsOf(tx, id);
      const signed = approved && versions.find((version) => version.number === approved.number)!;
      // A change still being written is nobody's business but the contractor's, unless work has started on it.
      const open = latest.status !== "approved" && (latest.status !== "draft" || ownRisk);
      return {
        id,
        number,
        title: signed ? recordOf(signed).description : latest.title,
        signed: signed && answered(signed),
        open: open ? { ...answered(versions.at(-1)!), status: latest.status, startedBy: ownRisk?.decidedBy ?? null } : null,
      };
    }),
  };
}
export type JobSummary = ReturnType<typeof jobSummary>;
