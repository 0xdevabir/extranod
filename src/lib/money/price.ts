import { MAX_MINOR } from "./currency";

export type TaxMode = "none" | "exclusive" | "inclusive";
export type TaxSettings = { taxMode: TaxMode; taxRateMilliPct: number };
export type PriceLine = { qtyMilli: number; unitMinor: number; markupMilliPct: number; taxable: boolean };
export type Price = { amounts: number[]; netMinor: number; taxMinor: number; totalMinor: number };

export class MoneyError extends RangeError {}

/** Division that rounds half away from zero. The only rounding in the app. */
export function divideRound(numerator: bigint, denominator: bigint): bigint {
  const negative = numerator < 0n !== denominator < 0n;
  const n = numerator < 0n ? -numerator : numerator;
  const d = denominator < 0n ? -denominator : denominator;
  const rounded = (2n * n + d) / (2n * d);
  return negative ? -rounded : rounded;
}

function checked(value: bigint): number {
  if (value > BigInt(MAX_MINOR) || value < -BigInt(MAX_MINOR)) throw new MoneyError("That amount is too big");
  return Number(value);
}

export function lineAmount(line: Omit<PriceLine, "taxable">): number {
  const raw = BigInt(line.qtyMilli) * BigInt(line.unitMinor) * BigInt(100_000 + line.markupMilliPct);
  return checked(divideRound(raw, 100_000_000n));
}

export function priceLines(lines: PriceLine[], { taxMode, taxRateMilliPct }: TaxSettings): Price {
  const amounts = lines.map(lineAmount);
  let sum = 0n;
  let base = 0n;
  lines.forEach((line, i) => {
    sum += BigInt(amounts[i]!);
    if (line.taxable) base += BigInt(amounts[i]!);
  });
  const rate = BigInt(taxRateMilliPct);
  let net = sum;
  let tax = 0n;
  let total = sum;
  if (taxMode === "exclusive") {
    tax = divideRound(base * rate, 100_000n);
    total = sum + tax;
  } else if (taxMode === "inclusive") {
    tax = base - divideRound(base * 100_000n, 100_000n + rate);
    net = sum - tax;
  }
  return { amounts, netMinor: checked(net), taxMinor: checked(tax), totalMinor: checked(total) };
}
