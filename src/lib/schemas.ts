import { z } from "zod";
import { CURRENCIES } from "./money";

/** Trims, joins accents, and refuses control characters. Used for every typed text. */
export const cleanText = (min: number, max: number, label: string) =>
  z
    .string()
    .transform((value) => value.normalize("NFC").replace(/\r\n?/g, "\n").trim())
    .pipe(
      z
        .string()
        .min(min, min === 1 ? `${label} is needed` : `${label} needs at least ${min} characters`)
        .max(max, `${label} can be ${max} characters at most`)
        .regex(/^[^\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]*$/, `${label} has characters we can't use`),
    );
export const optionalText = (max: number, label: string) =>
  z.union([z.null(), z.literal("").transform(() => null), cleanText(0, max, label).transform((v) => v || null)]);

export const uuid = z.uuid().transform((v) => v.toLowerCase());
export const currency = z.enum(CURRENCIES, "Choose a currency from the list");
export const taxMode = z.enum(["none", "exclusive", "inclusive"]);
export const taxRate = z.int().min(0).max(100_000, "Tax can be 100% at most");
export const markup = z.int().min(0).max(500_000, "Markup can be 500% at most");

export const email = z
  .string()
  .transform((v) => v.trim().toLowerCase())
  .pipe(z.email("That email address doesn't look right").max(200));

export const registerInput = z.object({
  businessName: cleanText(2, 80, "Business name"),
  email,
  password: z.string().min(10, "Use at least 10 characters for the password").max(200, "Use 200 characters at most"),
  currency: currency.optional(),
});

export const loginInput = z.object({ email: z.string().max(200), password: z.string().max(200) });

export const businessInput = z.object({
  name: cleanText(2, 80, "Business name"),
  phone: optionalText(30, "Phone number"),
  currency,
  taxMode,
  taxName: cleanText(1, 20, "Tax name"),
  taxRateMilliPct: taxRate,
  defaultMarkupMilliPct: markup,
  linkDays: z.union([z.literal(3), z.literal(14), z.literal(30)]),
});
export type BusinessInput = z.infer<typeof businessInput>;
