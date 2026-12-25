import { z } from "zod";
import { MAX_DAYS, MAX_LINES, MAX_PHOTOS } from "./draft";
import { CURRENCIES, MAX_MINOR } from "./money";
import { MAX_POINTS, MAX_STROKES, signatureProblem } from "./signature";

/** Trims, joins accents, and refuses control characters. Used for every typed text. */
export const cleanText = (min: number, max: number, label: string) =>
  z
    .string()
    .transform((value) => value.normalize("NFC").replace(/\r\n?/g, "\n").replace(/\t/g, " ").trim())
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

const minor = z.int().min(-MAX_MINOR).max(MAX_MINOR, "That amount is too big");
export const plainDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date")
  .refine((v) => {
    const date = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(v);
  }, "That date doesn't exist");

const jobFields = {
  name: cleanText(1, 80, "Job name"),
  clientName: optionalText(100, "Client name"),
  address: optionalText(200, "Address"),
  originalMinor: minor.min(0, "The agreed price can't be below zero"),
  plannedFinish: z.union([z.null(), z.literal("").transform(() => null), plainDate]),
};
export const jobInput = z.object({ id: uuid, ...jobFields });
export const jobPatch = z.object({ ...jobFields, archived: z.boolean(), used: z.literal(true) }).partial();
export type JobInput = z.infer<typeof jobInput>;
export type JobPatch = z.infer<typeof jobPatch>;

const savedItemFields = {
  name: cleanText(1, 120, "Name"),
  unit: cleanText(1, 12, "Unit"),
  unitPriceMinor: minor.min(0, "The price can't be below zero"),
  kind: z.enum(["labour", "item"]),
  markupMilliPct: markup,
  taxable: z.boolean(),
};
export const savedItemInput = z.object({ id: uuid, currency: currency.optional(), ...savedItemFields });
export const savedItemPatch = z.object({ ...savedItemFields, archived: z.boolean(), used: z.literal(true) }).partial();
export type SavedItemInput = z.infer<typeof savedItemInput>;
export type SavedItemPatch = z.infer<typeof savedItemPatch>;

const draftLine = z.object({
  id: z.string().min(1).max(40),
  description: cleanText(0, 500, "Description"),
  unit: cleanText(0, 12, "Unit"),
  qtyMilli: z.int().min(0).max(100_000_000, "That quantity is too big").nullable(),
  unitMinor: minor.nullable(),
  markupMilliPct: markup.nullable(),
  taxable: z.boolean(),
});
export const moneySettings = z.object({ currency, taxMode, taxName: cleanText(1, 20, "Tax name"), taxRateMilliPct: taxRate });
export const draftContent = z.object({
  description: cleanText(0, 500, "Description"),
  reason: z.enum(["client_asked", "hidden_problem", "design_change"]),
  addedDays: z.int().min(-MAX_DAYS).max(MAX_DAYS),
  money: moneySettings.nullable(),
  lines: z.array(draftLine).max(MAX_LINES, `An extra can have up to ${MAX_LINES} lines`),
  photoIds: z
    .array(uuid)
    .max(MAX_PHOTOS, `An extra can have up to ${MAX_PHOTOS} photos`)
    .refine((ids) => new Set(ids).size === ids.length, "The same photo is there twice"),
});

export const saveDraftInput = z.object({
  type: z.literal("save_draft"),
  extraId: uuid,
  versionId: uuid,
  jobId: uuid,
  rev: z.int().min(1).max(1e9),
  /** This version only cancels what was signed before. */
  cancels: z.boolean().default(false),
  content: draftContent,
});

const point = z.tuple([z.int().min(0).max(1000), z.int().min(0).max(1000)]);
export const signature = z.discriminatedUnion("kind", [
  z
    .object({ kind: z.literal("drawn"), strokes: z.array(z.array(point).min(1).max(MAX_POINTS)).max(MAX_STROKES) })
    .refine((s) => !signatureProblem(s.strokes), "That is too small to read as a signature. Sign across the box."),
  z.object({ kind: z.literal("typed") }),
]);

const total = z.int().min(-MAX_MINOR).max(MAX_MINOR);
/** What the client answered on the contractor's phone, with everything they were shown. */
export const decideInput = z
  .object({
    type: z.literal("decide"),
    opId: uuid,
    extraId: uuid,
    versionId: uuid,
    cancels: z.boolean(),
    content: draftContent,
    shown: z.object({
      businessName: cleanText(1, 100, "Business name"),
      businessPhone: cleanText(1, 40, "Phone number").nullable(),
      jobName: cleanText(1, 100, "Job name"),
      clientName: cleanText(1, 100, "Client name").nullable(),
      netMinor: total,
      taxMinor: total,
      totalMinor: total,
      jobTotalMinor: total,
    }),
    decision: z.enum(["approved", "declined"]),
    declineReason: cleanText(1, 500, "Reason").nullable(),
    signerName: cleanText(2, 100, "Name"),
    signature: signature.nullable(),
    deviceAt: z.iso.datetime(),
  })
  .refine((d) => d.decision === "declined" || d.signature, "Sign in the box first.");
export const discardInput = z.object({ type: z.literal("discard_draft"), extraId: uuid });
export const syncInput = z.discriminatedUnion("type", [saveDraftInput, discardInput, decideInput]);
export type SaveDraftInput = z.input<typeof saveDraftInput>;
export type DecideInput = z.input<typeof decideInput>;

export const riskInput = z.object({ decidedBy: cleanText(2, 100, "The name") });
export const billedInput = z.discriminatedUnion("billed", [
  z.object({ billed: z.literal(true), totalMinor: z.int().min(-1e15).max(1e15) }),
  z.object({ billed: z.literal(false) }),
]);
export const linkInput = z.object({ rev: z.int().min(0).max(1e9) });
export const questionInput = z.object({ id: uuid, body: cleanText(2, 1000, "Your question") });
export const answerInput = z.object({ answer: cleanText(1, 1000, "Your answer") });
/** An answer given on the client's own phone. */
export const linkDecideInput = z
  .object({
    contentHash: z.string().regex(/^[0-9a-f]{64}$/),
    shownJobTotalMinor: total,
    decision: z.enum(["approved", "declined"]),
    declineReason: cleanText(3, 500, "The reason").nullable(),
    signerName: cleanText(2, 100, "Name"),
    signature: signature.nullable(),
    deviceAt: z.iso.datetime(),
  })
  .refine((d) => d.decision === "declined" || d.signature, "Sign in the box first.")
  .refine((d) => d.decision === "approved" || d.declineReason, "Say why in a few words.");
export type LinkDecideInput = z.input<typeof linkDecideInput>;
