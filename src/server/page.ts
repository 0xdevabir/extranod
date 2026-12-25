import "server-only";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { COOKIE, sessionFor, type Session } from "./auth";
import { AppError } from "./errors";

/** Runs a lookup for a page and shows the normal 404 when it isn't theirs or doesn't exist. */
export function orNotFound<T>(lookup: () => T): T {
  try {
    return lookup();
  } catch (error) {
    if (error instanceof AppError && error.status === 404) notFound();
    throw error;
  }
}

// Kept out of auth.ts so the command-line scripts can use that without loading Next.
export async function currentSession(): Promise<Session | null> {
  return sessionFor((await cookies()).get(COOKIE)?.value);
}

/** Sends people without a session to sign in, then back. */
export async function requireSession(returnTo: string): Promise<Session> {
  const session = await currentSession();
  if (!session) redirect(`/login?next=${encodeURIComponent(returnTo)}`);
  return session;
}
