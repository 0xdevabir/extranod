import "server-only";
import crypto from "node:crypto";
import { eq, lt } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb, write } from "./db";
import { secureCookies } from "./env";
import { businesses, sessions, users } from "./schema";

const COOKIE = "extranod_session";
const DAY = 24 * 60 * 60 * 1000;
const SESSION_DAYS = 90;
const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export type Business = typeof businesses.$inferSelect;
export type Session = { userId: string; businessId: string; email: string; business: Business; tokenHash: string; expiresAt: number };

export const sha256 = (value: string | Buffer) => crypto.createHash("sha256").update(value).digest("hex");

function scrypt(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    crypto.scrypt(password.normalize("NFKC"), salt, 32, SCRYPT, (error, key) => (error ? reject(error) : resolve(key))),
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  return `scrypt$${salt.toString("base64url")}$${(await scrypt(password, salt)).toString("base64url")}`;
}

// Compared against when the email is unknown, so both answers take the same time.
const DUMMY = `scrypt$${Buffer.alloc(16).toString("base64url")}$${Buffer.alloc(32).toString("base64url")}`;

export async function checkPassword(password: string, stored: string | undefined): Promise<boolean> {
  const [, salt, hash] = (stored ?? DUMMY).split("$") as [string, string, string];
  const key = await scrypt(password, Buffer.from(salt, "base64url"));
  return crypto.timingSafeEqual(key, Buffer.from(hash, "base64url")) && stored !== undefined;
}

function cookieHeader(token: string, maxAgeSeconds: number): string {
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secureCookies() ? "; Secure" : ""}`;
}

/** Makes a session and returns the Set-Cookie value. */
export function startSession(userId: string): string {
  const token = crypto.randomBytes(32).toString("base64url");
  write((tx) => {
    tx.delete(sessions).where(lt(sessions.expiresAt, Date.now())).run();
    tx.insert(sessions).values({ tokenHash: sha256(token), userId, expiresAt: Date.now() + SESSION_DAYS * DAY }).run();
  });
  return cookieHeader(token, SESSION_DAYS * 24 * 60 * 60);
}

export function endSession(session: Session): string {
  write((tx) => tx.delete(sessions).where(eq(sessions.tokenHash, session.tokenHash)).run());
  return cookieHeader("", 0);
}

export function endAllSessions(userId: string): void {
  write((tx) => tx.delete(sessions).where(eq(sessions.userId, userId)).run());
}

function sessionFor(token: string | undefined): Session | null {
  if (!token || token.length > 100) return null;
  const tokenHash = sha256(token);
  const row = getDb()
    .select({ session: sessions, user: users, business: businesses })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .innerJoin(businesses, eq(businesses.id, users.businessId))
    .where(eq(sessions.tokenHash, tokenHash))
    .get();
  if (!row || row.session.expiresAt <= Date.now()) return null;
  return {
    userId: row.user.id,
    businessId: row.business.id,
    email: row.user.email,
    business: row.business,
    tokenHash,
    expiresAt: row.session.expiresAt,
  };
}

function tokenFrom(request: Request): string | undefined {
  return request.headers.get("cookie")?.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`))?.[1];
}

export function sessionFromRequest(request: Request): Session | null {
  return sessionFor(tokenFrom(request));
}

/** Pushes the end date forward at most once a day. Returns a new cookie when it did. */
export function renewSession(request: Request, session: Session): string | null {
  const token = tokenFrom(request);
  const expiresAt = Date.now() + SESSION_DAYS * DAY;
  if (!token || expiresAt - session.expiresAt < DAY) return null;
  write((tx) => tx.update(sessions).set({ expiresAt }).where(eq(sessions.tokenHash, session.tokenHash)).run());
  return cookieHeader(token, SESSION_DAYS * 24 * 60 * 60);
}

export async function currentSession(): Promise<Session | null> {
  return sessionFor((await cookies()).get(COOKIE)?.value);
}

/** For pages: sends people without a session to sign in, then back. */
export async function requireSession(returnTo: string): Promise<Session> {
  const session = await currentSession();
  if (!session) redirect(`/login?next=${encodeURIComponent(returnTo)}`);
  return session;
}
