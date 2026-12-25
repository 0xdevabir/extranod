import { daysText, titleOf, visibleLines, type DraftContent, type MoneySettings, type VisibleLine } from "./draft";
import { formatMoney, type Price } from "./money";
import type { Decision, Reason } from "./types";

/** Exactly what a client is shown and signs. This is what the fingerprint is made from. */
export type RecordContent = MoneySettings & {
  schema: 1;
  versionId: string;
  extraNumber: number;
  versionNumber: number;
  cancels: boolean;
  businessName: string;
  businessPhone: string | null;
  jobName: string;
  clientName: string | null;
  description: string;
  reason: Reason;
  addedDays: number;
  lines: VisibleLine[];
  netMinor: number;
  taxMinor: number;
  totalMinor: number;
  photos: { position: number; storedSha256: string }[];
  /** The signed version this one takes the place of. */
  replaces: { number: number; totalMinor: number; addedDays: number } | null;
};

/** The part of a record a phone can show before the server has seen it. */
export type Shown = Omit<RecordContent, "schema" | "versionId" | "photos" | "extraNumber" | "versionNumber"> & {
  extraNumber: number | null;
  versionNumber: number;
};

export function shownFrom(
  content: DraftContent & { money: MoneySettings },
  price: Price,
  around: Pick<Shown, "extraNumber" | "versionNumber" | "cancels" | "businessName" | "businessPhone" | "jobName" | "clientName" | "replaces">,
): Shown {
  return {
    ...around,
    ...content.money,
    description: titleOf(content),
    reason: content.reason,
    addedDays: content.addedDays,
    lines: visibleLines(content.lines, price),
    netMinor: price.netMinor,
    taxMinor: price.taxMinor,
    totalMinor: price.totalMinor,
  };
}

export function statementFor(decision: Decision, cancels: boolean): string {
  if (decision === "declined") return cancels ? "I do not agree to cancel this extra." : "I do not approve this extra work.";
  return cancels
    ? "I have seen the details above, and I agree to cancel this extra."
    : "I have seen the details, price and added days above, and I approve this extra work at this price.";
}

export const SMALL_PRINT =
  "ExtraNod keeps a clear signed record. Rules on signatures and contracts vary by place, so check what applies to you.";

/** The words on the approve button, so nobody signs without reading the amount. */
export function approveLabel({ totalMinor, currency, cancels }: Pick<Shown, "totalMinor" | "currency" | "cancels">): string {
  if (cancels) return "Agree to cancel";
  if (totalMinor === 0) return "Approve, no charge";
  return totalMinor > 0 ? `Approve ${formatMoney(totalMinor, currency)}` : `Approve ${formatMoney(-totalMinor, currency)} off`;
}

/** What a change to a signed extra does, in plain words. */
export function changesFrom(replaces: NonNullable<Shown["replaces"]>, now: Pick<Shown, "totalMinor" | "addedDays" | "currency">): string {
  const price = now.totalMinor - replaces.totalMinor;
  const days = now.addedDays - replaces.addedDays;
  const parts = [
    price === 0 ? "The price stays the same" : `The price goes ${price > 0 ? "up" : "down"} by ${formatMoney(Math.abs(price), now.currency)}`,
    days === 0 ? "the days stay the same" : `${daysText(days)} ${days > 0 ? "more" : "fewer"}`,
  ];
  return `${parts.join(", and ")}.`;
}
