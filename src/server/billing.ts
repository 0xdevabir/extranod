import "server-only";
import { eq } from "drizzle-orm";
import { write, type Db } from "./db";
import { AppError } from "./errors";
import { addEvent, eventsOf } from "./events";
import { getExtra } from "./extras";
import { nowIso } from "./jobs";
import { extras, extraVersions } from "./schema";

type Mark = { minor: number; at: string };

/** Every mark still standing, oldest first. The history is the only place an earlier mark is kept. */
function marksOf(tx: Db, extraId: string): Mark[] {
  const marks: Mark[] = [];
  for (const { type, payloadJson, at } of eventsOf(tx, extraId)) {
    if (type === "billed") marks.push({ minor: (JSON.parse(payloadJson) as Mark).minor, at });
    if (type === "not_billed") marks.pop();
  }
  return marks;
}

/** Notes that the signed price is on a bill. `shownMinor` is what the contractor saw, so a price signed since then isn't marked unseen. */
export function markBilled(businessId: string, id: string, shownMinor: number) {
  return write((tx) => {
    const extra = getExtra(businessId, id, tx);
    const signed = extra.currentApprovedVersionId && tx.select().from(extraVersions).where(eq(extraVersions.id, extra.currentApprovedVersionId)).get();
    if (!signed) throw new AppError(409, "not_signed", "The client hasn't signed this extra, so there is nothing to bill yet.");
    if (signed.totalMinor !== shownMinor) throw new AppError(409, "price_changed", "The signed price has changed since this page was opened. Check it and try again.");
    if (extra.billedMinor === signed.totalMinor) return { billedMinor: extra.billedMinor };
    tx.update(extras).set({ billedMinor: signed.totalMinor, billedAt: nowIso() }).where(eq(extras.id, id)).run();
    addEvent(tx, id, "billed", { minor: signed.totalMinor, currency: signed.currency, version: signed.number });
    return { billedMinor: signed.totalMinor };
  });
}

/** Takes off the last mark, and with it only that one: what was billed before it stays billed. */
export function undoBilled(businessId: string, id: string) {
  return write((tx) => {
    getExtra(businessId, id, tx);
    const before = marksOf(tx, id);
    if (!before.length) return { billedMinor: 0 };
    const left = before.at(-2);
    tx.update(extras).set({ billedMinor: left?.minor ?? 0, billedAt: left?.at ?? null }).where(eq(extras.id, id)).run();
    addEvent(tx, id, "not_billed");
    return { billedMinor: left?.minor ?? 0 };
  });
}
