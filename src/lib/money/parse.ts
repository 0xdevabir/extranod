import { decimalsOf, MAX_MINOR } from "./currency";

export type Parsed = { ok: true; value: number } | { ok: false; error: string };

const fail = (error: string): Parsed => ({ ok: false, error });

/**
 * Reads a typed number into a whole number of small units, digit by digit.
 * Accepts "," or "." as the decimal mark. Anything that could be read two ways is refused, because a guess here
 * would be a wrong price.
 */
export function parseDecimal(
  text: string,
  decimals: number,
  { min = 0, max = MAX_MINOR, example = "125.50" }: { min?: number; max?: number; example?: string } = {},
): Parsed {
  let input = text.normalize("NFKC").replace(/[\s'’]/g, "");
  if (!input) return fail("Type a number");
  let negative = false;
  if (/^[-\u2212]/.test(input)) {
    negative = true;
    input = input.slice(1);
  }
  if (!/^[\d.,]+$/.test(input) || !/\d/.test(input)) return fail(`Use digits only, like ${example}`);

  const unclear = () => fail(`Not clear. Type it like ${example}`);
  const isGrouped = (value: string, mark: string) => {
    const parts = value.split(mark);
    return /^\d{1,3}$/.test(parts[0]!) && parts.slice(1).every((part) => /^\d{3}$/.test(part));
  };

  const commas = input.split(",").length - 1;
  const dots = input.split(".").length - 1;
  let whole = input;
  let fraction = "";

  if (commas && dots) {
    const mark = input.lastIndexOf(",") > input.lastIndexOf(".") ? "," : ".";
    const group = mark === "," ? "." : ",";
    if (input.split(mark).length !== 2) return unclear();
    [whole, fraction] = input.split(mark) as [string, string];
    if (!isGrouped(whole, group)) return unclear();
    whole = whole.split(group).join("");
  } else if (commas + dots > 1) {
    const mark = commas ? "," : ".";
    if (!isGrouped(input, mark)) return unclear();
    whole = input.split(mark).join("");
  } else if (commas + dots === 1) {
    const mark = commas ? "," : ".";
    if (decimals === 0 && mark === "," && isGrouped(input, ",")) {
      // No decimals exist in this currency, so "1,234" can only mean 1234.
      whole = input.replace(",", "");
    } else {
      [whole, fraction] = input.split(mark) as [string, string];
      if (!whole && !fraction) return unclear();
    }
  }

  if (fraction.length > decimals) {
    if (decimals === 0) return fail("No decimals here. Type a whole number");
    return fail(`Use ${decimals} decimals at most, like ${example}`);
  }
  const joined = `${whole || "0"}${fraction.padEnd(decimals, "0")}`.replace(/^0+(?=\d)/, "");
  if (joined.length > 15) return fail("That number is too big");
  const value = negative && !/^0+$/.test(joined) ? -Number(joined) : Number(joined);
  if (value > max) return fail("That number is too big");
  if (value < min) return fail(min === 0 ? "This can't be below zero" : "That number is too small");
  return { ok: true, value };
}

export function parseMoney(text: string, currency: string, options: { allowNegative?: boolean; allowZero?: boolean } = {}): Parsed {
  const decimals = decimalsOf(currency);
  const example = decimals === 0 ? "1250" : decimals === 3 ? "125.500" : "125.50";
  const parsed = parseDecimal(text, decimals, { min: options.allowNegative ? -MAX_MINOR : 0, example });
  if (parsed.ok && parsed.value === 0 && options.allowZero === false) return fail("Type a price above zero");
  return parsed;
}

/** Quantity in thousandths: "1.5" is 1500. */
export function parseQuantity(text: string): Parsed {
  const parsed = parseDecimal(text, 3, { max: 100_000_000, example: "1.5" });
  if (parsed.ok && parsed.value === 0) return fail("Type a quantity above zero");
  return parsed;
}

/** Percentage in thousandths of a percent: "8.875" is 8875. */
export function parsePercent(text: string, maxPercent: number): Parsed {
  const parsed = parseDecimal(text.replace(/%\s*$/, ""), 3, { max: maxPercent * 1000, example: "20" });
  if (!parsed.ok && parsed.error === "That number is too big") return fail(`Use ${maxPercent}% or less`);
  return parsed;
}
