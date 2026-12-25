import { formatMilli, MoneyError, priceLines, type Price, type TaxMode } from "./money";
import type { Reason } from "./types";

export const MAX_PHOTOS = 6;
export const MAX_LINES = 20;
export const MAX_DAYS = 365;

/** Currency and tax are copied onto each extra, so changing the settings later can't change its price. */
export type MoneySettings = { currency: string; taxMode: TaxMode; taxName: string; taxRateMilliPct: number };

/**
 * A line as the contractor sees it. `unitMinor` (before markup) and `markupMilliPct` never reach the client.
 * A null number means the box is empty or can't be read yet, so the extra isn't ready to show.
 */
export type DraftLine = {
  id: string;
  description: string;
  unit: string;
  qtyMilli: number | null;
  unitMinor: number | null;
  markupMilliPct: number | null;
  taxable: boolean;
};

export type DraftContent = {
  /** Empty means "use the line descriptions". */
  description: string;
  reason: Reason;
  addedDays: number;
  money: MoneySettings | null;
  lines: DraftLine[];
  photoIds: string[];
};

/** A line as the client sees it. Unit cost and markup are left out by building it field by field. */
export type VisibleLine = { description: string; qtyMilli: number; unit: string; taxable: boolean; amountMinor: number };

export const emptyContent = (money: MoneySettings | null): DraftContent => ({
  description: "",
  reason: "client_asked",
  addedDays: 0,
  money,
  lines: [],
  photoIds: [],
});

/** What the extra is called: what was typed, or else its lines. */
export function titleOf(content: Pick<DraftContent, "description" | "lines">): string {
  if (content.description.trim()) return content.description.trim();
  const names = content.lines.map((line) => line.description.trim()).filter(Boolean);
  return names.join(", ").slice(0, 500);
}

/** A signed version, with what the contractor's screens show of it. Signed content always has a price. */
export function approvedView(number: number, content: DraftContent, { totalMinor, addedDays }: { totalMinor: number; addedDays: number }) {
  return { number, title: titleOf(content), photoId: content.photoIds[0] ?? null, totalMinor, addedDays, currency: content.money!.currency };
}

const filled = (line: DraftLine) => ({
  qtyMilli: line.qtyMilli ?? 0,
  unitMinor: line.unitMinor ?? 0,
  markupMilliPct: line.markupMilliPct ?? 0,
  taxable: line.taxable,
});

/** Null if there is no currency yet or an amount is too big to be real. */
export function priceOf(content: Pick<DraftContent, "money" | "lines">): Price | null {
  if (!content.money) return null;
  try {
    return priceLines(content.lines.map(filled), content.money);
  } catch (error) {
    if (error instanceof MoneyError) return null;
    throw error;
  }
}

export function visibleLines(lines: DraftLine[], price: Price): VisibleLine[] {
  return lines.map((line, i) => ({
    description: line.description.trim(),
    qtyMilli: line.qtyMilli ?? 0,
    unit: line.unit.trim(),
    taxable: line.taxable,
    amountMinor: price.amounts[i]!,
  }));
}

/** The first thing that stops this extra from being shown to a client, in words the contractor can act on. */
export function notReady(content: DraftContent, jobId: string | null, cancels = false): string | null {
  if (!jobId) return "Choose the job first.";
  if (!content.lines.length && !cancels) return "Add a price first.";
  if (!content.money) return "Your currency hasn't loaded yet. Open ExtraNod once with signal.";
  if (content.lines.some((line) => !line.description.trim())) return "Say what the extra is.";
  if (content.lines.some((line) => line.unitMinor === null)) return "Type a price.";
  if (content.lines.some((line) => line.qtyMilli === null || line.markupMilliPct === null)) return "Check the quantity and markup.";
  if (!priceOf(content)) return "That amount is too big.";
  return null;
}

/** "2.5 h", or nothing for a plain single item. */
export function quantityText(line: { qtyMilli: number; unit: string }): string {
  if (line.qtyMilli === 1000 && /^(each|item|)$/i.test(line.unit)) return "";
  return `${formatMilli(line.qtyMilli)} ${line.unit}`.trim();
}

/** "VAT 20%", for the line that explains the total. */
export function taxLabel(money: Pick<MoneySettings, "taxName" | "taxRateMilliPct">): string {
  return `${money.taxName} ${formatMilli(money.taxRateMilliPct)}%`;
}

export const daysText = (days: number) => `${Math.abs(days)} ${Math.abs(days) === 1 ? "day" : "days"}`;
