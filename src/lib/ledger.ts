import { formatMoney } from "./money";
import type { VersionStatus } from "./types";

/** What the ledger needs to know about one extra. */
export type LedgerExtra = {
  approved: { totalMinor: number; addedDays: number } | null;
  latest: { status: VersionStatus; totalMinor: number };
  ownRisk: boolean;
  billedMinor: number;
};

export type JobTotals = {
  originalMinor: number;
  approvedExtrasMinor: number;
  newTotalMinor: number;
  waitingMinor: number;
  atRiskMinor: number;
  billedMinor: number;
  unbilledMinor: number;
  daysAdded: number;
  newFinish: string | null;
};

/** Calendar days on a plain date. Uses UTC so daylight saving can't move the answer. */
export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

export function jobTotals(job: { originalMinor: number; plannedFinish: string | null }, extras: LedgerExtra[]): JobTotals {
  let approvedExtrasMinor = 0;
  let waitingMinor = 0;
  let atRiskMinor = 0;
  let billedMinor = 0;
  let daysAdded = 0;
  for (const extra of extras) {
    const approved = extra.approved?.totalMinor ?? 0;
    approvedExtrasMinor += approved;
    daysAdded += extra.approved?.addedDays ?? 0;
    billedMinor += extra.billedMinor;
    if (extra.latest.status === "sent") waitingMinor += extra.latest.totalMinor - approved;
    if (extra.ownRisk && extra.latest.status !== "approved") atRiskMinor += extra.latest.totalMinor - approved;
  }
  return {
    originalMinor: job.originalMinor,
    approvedExtrasMinor,
    newTotalMinor: job.originalMinor + approvedExtrasMinor,
    waitingMinor,
    atRiskMinor,
    billedMinor,
    unbilledMinor: approvedExtrasMinor - billedMinor,
    daysAdded,
    newFinish: job.plannedFinish ? addDays(job.plannedFinish, daysAdded) : null,
  };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2027-03-10" is "10 Mar 2027" for every reader, wherever they are. */
export function dateText(date: string): string {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

/** Where an approved extra stands with the bills. Null when there is nothing to bill. */
export function billingNote(approvedMinor: number, billedMinor: number, currency: string): string | null {
  const left = approvedMinor - billedMinor;
  const amount = formatMoney(Math.abs(left), currency);
  if (!left) return billedMinor ? "Billed" : null;
  if (left > 0) return billedMinor ? `${amount} more to bill` : "Not billed yet";
  return billedMinor > 0 ? `${amount} to take off a bill` : "Not taken off a bill yet";
}
