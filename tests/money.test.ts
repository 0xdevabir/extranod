import { describe, expect, it } from "vitest";
import {
  decimalsOf, divideRound, formatChange, formatMilli, formatMoney, lineAmount, MAX_MINOR, milliToInput, MoneyError,
  parseDecimal, parseMoney, parsePercent, parseQuantity, priceLines, toInput, type PriceLine, type TaxMode,
} from "@/lib/money";

const line = (qtyMilli: number, unitMinor: number, markupMilliPct = 0, taxable = true): PriceLine => ({ qtyMilli, unitMinor, markupMilliPct, taxable });

const examples: [string, TaxMode, number, PriceLine[], number[], number, number, number][] = [
  ["A GBP exclusive 20%", "exclusive", 20000, [line(1500, 4500), line(2000, 1235, 15000)], [6750, 2841], 9591, 1918, 11509],
  ["B EUR inclusive 21%", "inclusive", 21000, [line(3000, 4000)], [12000], 9917, 2083, 12000],
  ["C USD 8.875%, labour untaxed", "exclusive", 8875, [line(2000, 7500, 0, false), line(10500, 499)], [15000, 5240], 20240, 465, 20705],
  ["D JPY exclusive 10%", "exclusive", 10000, [line(3000, 1234)], [3702], 3702, 370, 4072],
  ["E GBP credit", "exclusive", 20000, [line(1000, -8000)], [-8000], -8000, -1600, -9600],
  ["G EUR exclusive 19%", "exclusive", 19000, [line(1000, 3333), line(1000, 3333), line(1000, 3334)], [3333, 3333, 3334], 10000, 1900, 11900],
  ["H no tax", "none", 20000, [line(1000, 2500)], [2500], 2500, 0, 2500],
  ["I GBP exclusive 20%", "exclusive", 20000, [line(1000, 12500)], [12500], 12500, 2500, 15000],
  ["J GBP inclusive with credit", "inclusive", 20000, [line(2500, 1999), line(1000, -1000)], [4998, -1000], 3332, 666, 3998],
];

describe("price examples from the plan", () => {
  it.each(examples)("%s", (_name, taxMode, taxRateMilliPct, lines, amounts, netMinor, taxMinor, totalMinor) => {
    expect(priceLines(lines, { taxMode, taxRateMilliPct })).toEqual({ amounts, netMinor, taxMinor, totalMinor });
  });

  it("F rounds half away from zero in both directions", () => {
    expect(lineAmount(line(500, 1))).toBe(1);
    expect(lineAmount(line(500, -1))).toBe(-1);
    expect(divideRound(5n, 2n)).toBe(3n);
    expect(divideRound(-5n, 2n)).toBe(-3n);
    expect(divideRound(4n, 3n)).toBe(1n);
  });

  it("refuses amounts above the limit, for a line and for a total", () => {
    expect(() => lineAmount(line(100_000_000, MAX_MINOR))).toThrow(MoneyError);
    expect(() => priceLines([line(1000, MAX_MINOR), line(1000, 1)], { taxMode: "none", taxRateMilliPct: 0 })).toThrow(MoneyError);
    expect(lineAmount(line(1000, MAX_MINOR))).toBe(MAX_MINOR);
  });

  it("gives zero for no lines, as a cancelled extra has", () => {
    expect(priceLines([], { taxMode: "exclusive", taxRateMilliPct: 20000 })).toEqual({ amounts: [], netMinor: 0, taxMinor: 0, totalMinor: 0 });
  });
});

describe("reading typed numbers", () => {
  const good: [string, number, number][] = [
    ["125", 2, 12500], ["125.5", 2, 12550], ["125,5", 2, 12550], ["0.01", 2, 1], [".5", 2, 50], ["5.", 2, 500],
    ["1,234.50", 2, 123450], ["1.234,50", 2, 123450], ["1 234,50", 2, 123450], ["1,234,567", 2, 123456700],
    ["1.234.567,8", 2, 123456780], ["1'234.50", 2, 123450], ["1,234", 3, 1234], ["1.234", 3, 1234], ["1,234", 0, 1234],
    ["１２.５", 2, 1250], ["007", 2, 700],
  ];
  it.each(good)("%s with %i decimals", (text, decimals, value) => {
    expect(parseDecimal(text, decimals)).toEqual({ ok: true, value });
  });

  const bad: [string, number][] = [
    ["", 2], ["abc", 2], ["12a", 2], [".", 2], ["1,234.5,6", 2], ["1,234", 2], ["1.234", 2], ["1.234", 0], ["12.5", 0], ["12.345", 2],
    ["1,23,456", 2], ["12,34.50", 2], ["1..2", 2], ["1e5", 2], ["-5", 2], ["9999999999999999999", 2], ["--5", 2], ["∞", 2],
  ];
  it.each(bad)("refuses %s with %i decimals", (text, decimals) => {
    expect(parseDecimal(text, decimals).ok).toBe(false);
  });

  it("allows credits only where asked", () => {
    expect(parseMoney("-80", "GBP", { allowNegative: true })).toEqual({ ok: true, value: -8000 });
    expect(parseMoney("\u221280,00", "EUR", { allowNegative: true })).toEqual({ ok: true, value: -8000 });
    expect(parseMoney("-0", "GBP", { allowNegative: true })).toEqual({ ok: true, value: 0 });
    expect(parseMoney("0", "GBP", { allowZero: false }).ok).toBe(false);
  });

  it("knows each currency's decimals", () => {
    expect([decimalsOf("JPY"), decimalsOf("EUR"), decimalsOf("KWD")]).toEqual([0, 2, 3]);
    expect(parseMoney("1234", "JPY")).toEqual({ ok: true, value: 1234 });
    expect(parseMoney("1.500", "KWD")).toEqual({ ok: true, value: 1500 });
  });

  it("reads quantities and percentages in thousandths, within limits", () => {
    expect(parseQuantity("1.5")).toEqual({ ok: true, value: 1500 });
    expect(parseQuantity("0").ok).toBe(false);
    expect(parseQuantity("100000")).toEqual({ ok: true, value: 100_000_000 });
    expect(parseQuantity("100000.001").ok).toBe(false);
    expect(parsePercent("8.875", 100)).toEqual({ ok: true, value: 8875 });
    expect(parsePercent("20 %", 100)).toEqual({ ok: true, value: 20000 });
    expect(parsePercent("101", 100)).toEqual({ ok: false, error: "Use 100% or less" });
  });
});

describe("showing money", () => {
  it("writes the currency code, groups and minus sign the same way everywhere", () => {
    expect(formatMoney(11509, "EUR")).toBe("EUR\u00a0115.09");
    expect(formatMoney(123456789, "GBP")).toBe("GBP\u00a01,234,567.89");
    expect(formatMoney(-9600, "GBP")).toBe("\u2212GBP\u00a096.00");
    expect(formatMoney(4072, "JPY")).toBe("JPY\u00a04,072");
    expect(formatMoney(5, "KWD")).toBe("KWD\u00a00.005");
    expect(formatMoney(MAX_MINOR, "USD")).toBe("USD\u00a010,000,000,000.00");
    expect(formatChange(3491, "GBP")).toBe("+GBP\u00a034.91");
  });
  it("goes back into inputs unchanged", () => {
    expect(formatMilli(1500)).toBe("1.5");
    expect(formatMilli(10000)).toBe("10");
    expect(milliToInput(8875)).toBe("8.875");
    expect(toInput(-123450, 2)).toBe("-1234.50");
    expect(parseMoney(toInput(-123450, 2), "EUR", { allowNegative: true })).toEqual({ ok: true, value: -123450 });
  });
});
