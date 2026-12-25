import "server-only";
import { eq } from "drizzle-orm";
import { newId } from "@/lib/id";
import type { DraftContent, DraftLine } from "@/lib/draft";
import type { Stroke } from "@/lib/signature";
import { register, updateBusiness } from "./accounts";
import { markBilled } from "./billing";
import { getDb } from "./db";
import { isLocalAddress } from "./env";
import { saveDraft, startAtOwnRisk } from "./extras";
import { createJob } from "./jobs";
import { askQuestion, clientPage, createLink, decideByLink, markSeen, openLink } from "./links";
import { savePhoto } from "./photos";
import { decideOnPhone } from "./records";
import { createSavedItem } from "./saved-items";
import { businesses, users } from "./schema";

export const DEMO = { email: "demo@example.com", password: "demo-harbour-2027" };
const BUSINESS = "Demo: Harbour Tiling";
const MONEY = { currency: "EUR", taxMode: "exclusive", taxName: "VAT", taxRateMilliPct: 23_000 } as const;

/** Why this machine must not get an account whose password is printed in the README. */
export function whyNoDemo(): string | null {
  if (process.env.NODE_ENV === "production") return "Demo data is for trying ExtraNod out, so it won't go in with NODE_ENV=production.";
  if (!isLocalAddress()) return "Demo data is for this computer only. APP_URL is not a localhost address.";
  return null;
}

type Line = [description: string, unitMinor: number, over?: Partial<DraftLine>];
type Work = { description: string; reason: DraftContent["reason"]; days?: number; lines: Line[]; scene: string };

/** A loose, looping name-like scrawl. */
function scrawl(seed: number): Stroke[] {
  const loops: Stroke = Array.from({ length: 70 }, (_, i) => {
    const t = i / 69;
    const wave = Math.sin(t * (17 + seed) + seed) * (150 - 95 * t);
    return [Math.round(130 + t * 640 + Math.cos(t * (17 + seed) + seed) * 34), Math.round(530 + wave - (i < 9 ? (9 - i) * 26 : 0))];
  });
  return [loops, [[240, 800], [520, 770], [840, 745]]];
}

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

/**
 * One business with two jobs and an extra in every state, made by the same functions the app itself uses.
 * Returns false if the demo is already there.
 */
export async function seedDemo(photo: (scene: string) => Promise<Buffer>): Promise<boolean> {
  const refusal = whyNoDemo();
  if (refusal) throw new Error(refusal);
  if (getDb().select().from(users).where(eq(users.email, DEMO.email)).get()) return false;

  const { userId } = await register({ businessName: BUSINESS, ...DEMO, currency: "EUR" });
  const { businessId } = getDb().select().from(users).where(eq(users.id, userId)).get()!;
  getDb().update(businesses).set({ isDemo: true }).where(eq(businesses.id, businessId)).run();
  updateBusiness(businessId, { name: BUSINESS, phone: null, ...MONEY, defaultMarkupMilliPct: 15_000, linkDays: 14 });

  const item = (name: string, unit: string, unitPriceMinor: number, kind: "labour" | "item" = "item", markupMilliPct = 0) =>
    createSavedItem(businessId, { id: newId(), name, unit, unitPriceMinor, kind, markupMilliPct, taxable: true });
  item("Move the drain", "each", 9_357);
  item("Labour", "hour", 4_500, "labour");
  item("Level the floor", "m2", 1_800);
  item("Waterproof a wall", "m2", 2_650);
  item("Stop valve", "each", 3_900, "item", 15_000);

  const job = (name: string, clientName: string, originalMinor: number, finish: number) =>
    createJob(businessId, { id: newId(), name, clientName, address: null, originalMinor, plannedFinish: inDays(finish) }).id;

  async function draft(jobId: string, { description, reason, days = 0, lines, scene }: Work) {
    const extraId = newId();
    const input = {
      type: "save_draft" as const,
      extraId,
      versionId: newId(),
      jobId,
      rev: 1,
      cancels: false,
      content: {
        description,
        reason,
        addedDays: days,
        money: MONEY,
        lines: lines.map(([text, unitMinor, over]) => ({ id: newId(), description: text, unit: "each", qtyMilli: 1000, unitMinor, markupMilliPct: 0, taxable: true, ...over })),
        photoIds: [] as string[],
      },
    };
    saveDraft(businessId, input);
    const photoId = newId();
    await savePhoto(businessId, extraId, photoId, await photo(scene));
    const saved = { ...input, rev: 2, content: { ...input.content, photoIds: [photoId] } };
    saveDraft(businessId, saved);
    return saved;
  }
  type Draft = Awaited<ReturnType<typeof draft>>;

  const send = ({ versionId, rev }: Draft) => createLink(businessId, versionId, rev).url.split("/a/")[1]!;
  function shown(token: string) {
    const opened = openLink(token);
    if (opened.state !== "live") throw new Error("The demo link doesn't open.");
    return clientPage(opened);
  }
  function answer(token: string, signerName: string, declineReason: string | null, seed: number) {
    markSeen(token, null);
    const { contentHash, totalWithMinor } = shown(token);
    decideByLink(token, null, {
      contentHash,
      shownJobTotalMinor: totalWithMinor,
      decision: declineReason ? "declined" : "approved",
      declineReason,
      signerName,
      signature: declineReason ? null : { kind: "drawn", strokes: scrawl(seed) },
      deviceAt: new Date().toISOString(),
    });
  }

  const ANNA = "Anna Kowalska";
  const bathroom = job("Mill Lane bathroom", ANNA, 1_200_000, 24);
  const kitchen = job("Quay Street kitchen floor", "Tom Byrne", 645_000, 12);

  // Signed on the contractor's phone, and billed.
  const drain = await draft(bathroom, { description: "Move the drain to the middle of the shower", reason: "client_asked", days: 1, lines: [["Move the drain", 9_357]], scene: "drain" });
  const total = { netMinor: 9_357, taxMinor: 2_152, totalMinor: 11_509, jobTotalMinor: 1_211_509 };
  decideOnPhone(businessId, {
    type: "decide",
    opId: newId(),
    extraId: drain.extraId,
    versionId: drain.versionId,
    cancels: false,
    content: drain.content,
    shown: { businessName: BUSINESS, businessPhone: null, jobName: "Mill Lane bathroom", clientName: ANNA, ...total },
    decision: "approved",
    declineReason: null,
    signerName: ANNA,
    signature: { kind: "drawn", strokes: scrawl(2) },
    deviceAt: new Date().toISOString(),
  });
  markBilled(businessId, drain.extraId, total.totalMinor);

  const joists = await draft(bathroom, {
    description: "Replace two rotten joists under the bath",
    reason: "hidden_problem",
    days: 2,
    lines: [["Labour", 4_500, { unit: "hour", qtyMilli: 6_000 }], ["Timber and hangers", 8_400, { markupMilliPct: 15_000 }]],
    scene: "joists",
  });
  answer(send(joists), ANNA, null, 4);

  // Signed once, then made bigger. The change is still waiting, so the first price stands.
  const heating = await draft(bathroom, { description: "Heating mat under the tiles", reason: "client_asked", days: 1, lines: [["Heating mat, 3 m2, fitted", 41_000]], scene: "heating" });
  answer(send(heating), ANNA, null, 1);
  const bigger: Draft = {
    ...heating,
    versionId: newId(),
    rev: 3,
    content: { ...heating.content, description: "Heating mat under the tiles, up to the window", lines: [{ ...heating.content.lines[0]!, description: "Heating mat, 4.5 m2, fitted", unitMinor: 56_500 }] },
  };
  saveDraft(businessId, bigger);
  send(bigger);

  const door = await draft(bathroom, { description: "Turn the door to open outwards", reason: "design_change", lines: [["Rehang the door and patch the frame", 14_500]], scene: "door" });
  answer(send(door), ANNA, "We can live with it as it is.", 0);

  const valve = await draft(bathroom, { description: "New stop valve, the old one won't close", reason: "hidden_problem", lines: [["Stop valve", 3_900, { markupMilliPct: 15_000 }], ["Labour", 4_500, { unit: "hour" }]], scene: "valve" });
  startAtOwnRisk(businessId, valve.extraId, "Marek");

  await send(await draft(bathroom, { description: "Waterproof the wall behind the shower", reason: "hidden_problem", days: 1, lines: [["Waterproof a wall", 2_650, { unit: "m2", qtyMilli: 6_500 }]], scene: "shower" }));

  const level = send(await draft(kitchen, { description: "Level the floor before tiling, it drops 14 mm", reason: "hidden_problem", days: 1, lines: [["Level the floor", 1_800, { unit: "m2", qtyMilli: 14_000 }]], scene: "floor" }));
  markSeen(level, null);
  askQuestion(level, null, { id: newId(), body: "Can we skip this if we use smaller tiles?" });

  await draft(kitchen, { description: "Socket behind the fridge", reason: "client_asked", lines: [["Second socket, wired and tested", 9_800]], scene: "socket" });
  return true;
}
