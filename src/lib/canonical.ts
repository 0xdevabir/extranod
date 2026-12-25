/**
 * One exact way to write a value down, so the same content always gives the same fingerprint:
 * keys in order, no spaces, text in one Unicode form, whole numbers only.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value === "boolean") return String(value);
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) throw new TypeError("Only whole numbers can be recorded");
    return String(value === 0 ? 0 : value);
  }
  if (typeof value === "string") return JSON.stringify(value.normalize("NFC"));
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    const entries = Object.entries(value).filter(([, v]) => v !== undefined);
    entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([key, v]) => `${JSON.stringify(key.normalize("NFC"))}:${canonicalJson(v)}`).join(",")}}`;
  }
  throw new TypeError("That can't be recorded");
}
