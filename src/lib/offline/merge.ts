import type { ExtraView } from "@/server/extras";
import { approvedView, priceOf, titleOf, type DraftContent } from "../draft";
import { jobTotals, type JobTotals } from "../ledger";
import type { VersionStatus } from "../types";
import type { AppState } from "./store";

/** One extra as this phone knows it: the server's list, plus what was signed or changed here since. */
export type Row = {
  id: string;
  jobId: string | null;
  /** Null until the server has given it one. */
  number: number | null;
  content: DraftContent;
  title: string;
  totalMinor: number;
  latest: { id: string; number: number; status: VersionStatus; cancels: boolean };
  approved: ExtraView["approved"];
  ownRisk: ExtraView["ownRisk"];
  billedMinor: number;
  /** A signature that only this phone holds so far. */
  unsavedAnswer: boolean;
  /** A draft the server has never seen. */
  onlyHere: boolean;
  link: ExtraView["link"];
  openQuestions: number;
  /** The client answered and the contractor hasn't looked yet. */
  unseenAnswer: boolean;
  /** Which version that answer was for. */
  answered: ExtraView["answered"];
  createdAt: string;
};

export function mergeExtras({ boot, drafts, signed, removed }: Pick<AppState, "boot" | "drafts" | "signed" | "removed">): Row[] {
  const rows = new Map<string, Row>();
  for (const extra of boot?.extras ?? []) {
    const { id, number, status, cancels, title, totalMinor, content } = extra.latest;
    rows.set(extra.id, { ...extra, content, title, totalMinor, latest: { id, number, status, cancels }, unsavedAnswer: false, onlyHere: false });
  }

  for (const { extraId, body, draft, done, createdAt } of signed) {
    const before = rows.get(extraId);
    const number = !before ? 1 : before.latest.id === body.versionId ? before.latest.number : before.latest.number + 1;
    const { totalMinor } = body.shown;
    rows.set(extraId, {
      id: extraId,
      jobId: draft.jobId,
      number: before?.number ?? null,
      content: draft.content,
      title: titleOf(draft.content),
      totalMinor,
      latest: { id: body.versionId, number, status: body.decision, cancels: body.cancels },
      approved: body.decision === "approved" ? approvedView(number, draft.content, { totalMinor, addedDays: draft.content.addedDays }) : (before?.approved ?? null),
      ownRisk: before?.ownRisk ?? null,
      billedMinor: before?.billedMinor ?? 0,
      unsavedAnswer: !done,
      onlyHere: false,
      link: null,
      openQuestions: 0,
      unseenAnswer: before?.unseenAnswer ?? false,
      answered: before?.answered ?? null,
      createdAt: before?.createdAt ?? createdAt,
    });
  }

  for (const id of removed) {
    const row = rows.get(id);
    if (row?.latest.status !== "draft") continue;
    // The signed version under a deleted change is what counts again.
    if (row.approved) rows.set(id, { ...row, title: row.approved.title, totalMinor: row.approved.totalMinor, latest: { ...row.latest, number: row.approved.number, status: "approved", cancels: false } });
    else rows.delete(id);
  }

  for (const draft of drafts) {
    if (draft.awaitingPhoto || draft.untouched) continue;
    const before = rows.get(draft.id);
    const number = !before ? 1 : before.latest.status === "draft" ? before.latest.number : before.latest.number + 1;
    rows.set(draft.id, {
      id: draft.id,
      jobId: draft.jobId,
      number: before?.number ?? null,
      content: draft.content,
      title: titleOf(draft.content),
      totalMinor: priceOf(draft.content)?.totalMinor ?? 0,
      latest: { id: draft.versionId, number, status: "draft", cancels: draft.cancels },
      approved: before?.approved ?? null,
      ownRisk: before?.ownRisk ?? null,
      billedMinor: before?.billedMinor ?? 0,
      unsavedAnswer: before?.unsavedAnswer ?? false,
      onlyHere: draft.syncedRev === 0,
      link: null,
      openQuestions: 0,
      unseenAnswer: before?.unseenAnswer ?? false,
      answered: before?.answered ?? null,
      createdAt: before?.createdAt ?? draft.createdAt,
    });
  }
  return [...rows.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function totalsOf(job: { id: string; originalMinor: number; plannedFinish: string | null }, rows: Row[]): JobTotals {
  return jobTotals(
    job,
    rows
      .filter((row) => row.jobId === job.id)
      .map(({ approved, latest, totalMinor, ownRisk, billedMinor }) => ({ approved, latest: { status: latest.status, totalMinor }, ownRisk: !!ownRisk, billedMinor })),
  );
}
