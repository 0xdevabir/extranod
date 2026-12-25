import type { TaxMode } from "./money";
import type { Reason } from "./types";

export const MAX_PHOTOS = 6;
export const MAX_LINES = 20;

/** Currency and tax are copied onto each extra, so changing the settings later can't change its price. */
export type MoneySettings = { currency: string; taxMode: TaxMode; taxName: string; taxRateMilliPct: number };

/** A line as the contractor sees it. `unitMinor` before markup and `markupMilliPct` never reach the client. */
export type DraftLine = {
  id: string;
  description: string;
  unit: string;
  qtyMilli: number;
  unitMinor: number;
  markupMilliPct: number;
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
