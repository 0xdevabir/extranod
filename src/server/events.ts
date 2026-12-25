import "server-only";
import { asc, desc, eq } from "drizzle-orm";
import { canonicalJson } from "@/lib/canonical";
import { sha256 } from "./auth";
import type { Db } from "./db";
import { extraEvents } from "./schema";

export type EventType =
  | "locked"
  | "sent"
  | "link_off"
  | "seen"
  | "question"
  | "answer"
  | "approved"
  | "declined"
  | "late_answer"
  | "offline_overlap"
  | "new_version"
  | "risk"
  | "billed"
  | "not_billed";

export type ExtraEvent = typeof extraEvents.$inferSelect;
type Payload = Record<string, string | number | boolean | null>;

const hashOf = (event: Omit<ExtraEvent, "hash" | "payloadJson">, payload: unknown) =>
  sha256(canonicalJson({ extraId: event.extraId, seq: event.seq, type: event.type, payload, at: event.at, prevHash: event.prevHash }));

/** Adds to an extra's history. Must run inside the same transaction as the change it describes. */
export function addEvent(tx: Db, extraId: string, type: EventType, payload: Payload = {}, at = new Date().toISOString()): void {
  const last = tx.select().from(extraEvents).where(eq(extraEvents.extraId, extraId)).orderBy(desc(extraEvents.seq)).get();
  const event = { extraId, seq: (last?.seq ?? 0) + 1, type, at, prevHash: last?.hash ?? "" };
  tx.insert(extraEvents).values({ ...event, payloadJson: JSON.stringify(payload), hash: hashOf(event, payload) }).run();
}

export const eventsOf = (tx: Db, extraId: string): ExtraEvent[] =>
  tx.select().from(extraEvents).where(eq(extraEvents.extraId, extraId)).orderBy(asc(extraEvents.seq)).all();

/** False if any entry was changed, removed from the middle or put out of order. */
export function chainHolds(events: ExtraEvent[]): boolean {
  let prevHash = "";
  return events.every((event, i) => {
    const good = event.seq === i + 1 && event.prevHash === prevHash && event.hash === hashOf(event, JSON.parse(event.payloadJson));
    prevHash = event.hash;
    return good;
  });
}
