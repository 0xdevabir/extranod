export const MAX_MINOR = 1_000_000_000_000;

export const CURRENCIES = [
  "AED", "AUD", "BDT", "BRL", "CAD", "CHF", "CZK", "DKK", "EUR", "GBP", "HKD", "HUF", "ILS", "INR", "JPY", "KES",
  "KRW", "KWD", "LKR", "MXN", "MYR", "NGN", "NOK", "NZD", "PHP", "PKR", "PLN", "RON", "SAR", "SEK", "SGD", "THB",
  "TRY", "USD", "ZAR",
] as const;
export type Currency = (typeof CURRENCIES)[number];

const names = new Map<string, number>();

/** How many decimals a currency uses: JPY 0, EUR 2, KWD 3. */
export function decimalsOf(currency: string): number {
  let decimals = names.get(currency);
  if (decimals === undefined) {
    decimals = new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
    names.set(currency, decimals);
  }
  return decimals;
}

/** Turns a whole number of small units into digits, without floating point: 1234567 with 2 decimals is "12,345.67". */
export function formatScaled(value: number, decimals: number, group = true): string {
  if (!Number.isSafeInteger(value)) throw new RangeError("Not a whole amount");
  const digits = Math.abs(value).toString().padStart(decimals + 1, "0");
  const whole = digits.slice(0, digits.length - decimals);
  const fraction = decimals ? `.${digits.slice(-decimals)}` : "";
  return `${value < 0 ? "\u2212" : ""}${group ? whole.replace(/\B(?=(\d{3})+$)/g, ",") : whole}${fraction}`;
}

/** "EUR 115.09". Same result on the phone and the server, whatever their language settings. */
export function formatMoney(minor: number, currency: string): string {
  const text = formatScaled(Math.abs(minor), decimalsOf(currency));
  return `${minor < 0 ? "\u2212" : ""}${currency}\u00a0${text}`;
}

/** "+EUR 115.09" or "−EUR 96.00", for changes to a total. */
export function formatChange(minor: number, currency: string): string {
  return minor > 0 ? `+${formatMoney(minor, currency)}` : formatMoney(minor, currency);
}

/** 1500 is "1.5", 2000 is "2". For quantities and percentages held in thousandths. */
export function formatMilli(milli: number): string {
  return formatScaled(milli, 3).replace(/\.?0+$/, "");
}

/** The plain form put back into an input: "1234.5", no grouping. */
export function toInput(value: number, decimals: number): string {
  return formatScaled(value, decimals, false).replace("\u2212", "-");
}
export function milliToInput(milli: number): string {
  return toInput(milli, 3).replace(/\.?0+$/, "");
}
