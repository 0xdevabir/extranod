import "server-only";
import { eq, lt } from "drizzle-orm";
import { sha256 } from "./auth";
import { write } from "./db";
import { trustProxy } from "./env";
import { AppError } from "./errors";
import { rateLimits } from "./schema";

const MINUTE = 60_000;
export const LIMITS = {
  login: { max: 5, windowMs: 15 * MINUTE },
  register: { max: 10, windowMs: 60 * MINUTE },
  linkView: { max: 60, windowMs: MINUTE },
  linkAction: { max: 10, windowMs: MINUTE },
} as const;

/** Adds one to a counter and refuses when it goes over. */
export function hit(name: keyof typeof LIMITS, id: string, scale = 1): void {
  const { max, windowMs } = LIMITS[name];
  const key = `${name}:${id}`;
  const now = Date.now();
  const count = write((tx) => {
    const row = tx.select().from(rateLimits).where(eq(rateLimits.key, key)).get();
    const fresh = !row || row.windowStart + windowMs <= now;
    const next = fresh ? { key, windowStart: now, count: 1 } : { ...row, count: row.count + 1 };
    tx.insert(rateLimits).values(next).onConflictDoUpdate({ target: rateLimits.key, set: next }).run();
    if (fresh) tx.delete(rateLimits).where(lt(rateLimits.windowStart, now - 24 * 60 * MINUTE)).run();
    return next.count;
  });
  if (count > max * scale) {
    throw new AppError(429, "slow_down", `Too many tries. Wait ${windowMs > MINUTE ? "a few minutes" : "a minute"} and try again.`);
  }
}

export function clearLimit(name: keyof typeof LIMITS, id: string): void {
  write((tx) => tx.delete(rateLimits).where(eq(rateLimits.key, `${name}:${id}`)).run());
}

/** Limits by address. Without a trusted proxy the address is unknown, so everyone shares one bucket ten times the size. */
export function hitByIp(name: keyof typeof LIMITS, headers: Headers): void {
  // The last entry is the one our own proxy added; earlier ones can be made up by the sender.
  const ip = trustProxy() ? headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() : undefined;
  if (ip) hit(name, ip);
  else hit(name, "shared", 10);
}

/** Answers and questions: limited by sender, and by link. Only a hash of the link is kept. */
export function limitLink(headers: Headers, token: string): void {
  hitByIp("linkAction", headers);
  hit("linkAction", sha256(token));
}
