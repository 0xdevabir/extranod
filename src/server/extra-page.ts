import "server-only";
import { historyLine } from "@/lib/history";
import { getDb } from "./db";
import { eventsOf, type EventType } from "./events";
import { contentOf, getExtra, listExtras, versionsOf } from "./extras";
import { getJob } from "./jobs";
import { linkUrl, linkWorks, newestLink, questionsOf, questionView } from "./links";
import { decisionOf, decisionView } from "./records";

/** Everything the contractor's page about one extra shows. */
export function extraPage(businessId: string, id: string) {
  const tx = getDb();
  const extra = getExtra(businessId, id);
  const job = getJob(businessId, extra.jobId);
  const versions = versionsOf(tx, id);
  const latest = versions.at(-1)!;
  // While a change is being drafted, the page still shows what the client was last shown.
  const seen = versions.findLast((version) => version.lockedAt) ?? null;
  const decision = seen && decisionOf(tx, seen.id);
  const link = seen && newestLink(tx, seen.id);
  const events = eventsOf(tx, id);
  const names = new Set(events.map((event) => event.type));
  return {
    job,
    view: listExtras(businessId, extra.jobId).find((e) => e.id === id)!,
    latest,
    seen,
    photoIds: seen ? contentOf(seen).photoIds : [],
    decision: decision ? decisionView(decision) : null,
    link: link && linkWorks(link) ? { id: link.id, url: linkUrl(link), seenAt: link.firstSeenAt, expiresAt: link.viewUntil ?? link.expiresAt } : null,
    questions: seen ? questionsOf(tx, seen.id).map(questionView) : [],
    /** Every version with an answer, newest first. Each has a record of its own. */
    records: versions
      .flatMap(({ id: versionId, number, totalMinor, cancels }) => {
        const answer = decisionOf(tx, versionId);
        return answer ? [{ number, totalMinor, cancels, decision: answer.decision }] : [];
      })
      .reverse(),
    billedAt: extra.billedAt,
    lateAnswer: names.has("late_answer"),
    overlap: names.has("offline_overlap"),
    history: events
      .map((event) => ({ seq: event.seq, at: event.at, text: historyLine(event.type as EventType, JSON.parse(event.payloadJson), job.clientName) }))
      .filter((line) => line.text !== null),
  };
}
export type ExtraPage = ReturnType<typeof extraPage>;
