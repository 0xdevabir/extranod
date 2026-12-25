import { newId } from "../id";
import type { LocalDb } from "./db";

const LEASE_MS = 120_000;
const me = newId();

/**
 * Only one tab sends at a time. Web Locks are missing over plain http, so there a note in the shared
 * storage says who is sending. The note runs out by itself if that tab is closed.
 * Returns false when another tab holds the note.
 */
export async function withSendLock(db: LocalDb, name: string, work: (stillMine: () => Promise<void>) => Promise<void>): Promise<boolean> {
  if (navigator.locks) {
    await navigator.locks.request(name, () => work(async () => {}));
    return true;
  }
  const take = async () => {
    const tx = db.transaction("cache", "readwrite");
    const lease = (await tx.store.get("lease")) as { owner: string; until: number } | undefined;
    const free = !lease || lease.owner === me || lease.until < Date.now();
    if (free) await tx.store.put({ owner: me, until: Date.now() + LEASE_MS }, "lease");
    await tx.done;
    return free;
  };
  if (!(await take())) return false;
  try {
    await work(async () => void (await take()));
  } finally {
    await db.delete("cache", "lease").catch(() => {});
  }
  return true;
}
