import "server-only";
import { eq } from "drizzle-orm";
import type { z } from "zod";
import { newId } from "@/lib/id";
import type { BusinessInput, registerInput } from "@/lib/schemas";
import { checkPassword, endAllSessions, hashPassword, type Business } from "./auth";
import { getDb, write } from "./db";
import { AppError } from "./errors";
import { clearLimit, hit } from "./rate-limit";
import { businesses, users } from "./schema";

export async function register(input: z.output<typeof registerInput>): Promise<{ userId: string }> {
  const passwordHash = await hashPassword(input.password);
  const userId = newId();
  const businessId = newId();
  write((tx) => {
    if (tx.select({ id: users.id }).from(users).where(eq(users.email, input.email)).get()) {
      throw new AppError(409, "email_taken", "That email already has an account. Sign in instead.");
    }
    tx.insert(businesses)
      .values({
        id: businessId,
        name: input.businessName,
        currency: input.currency ?? "EUR",
        taxMode: "exclusive",
        taxName: "VAT",
        taxRateMilliPct: 20_000,
        defaultMarkupMilliPct: 0,
        linkDays: 14,
      })
      .run();
    tx.insert(users).values({ id: userId, businessId, email: input.email, passwordHash }).run();
  });
  return { userId };
}

export async function login(emailText: string, password: string): Promise<{ userId: string }> {
  const email = emailText.trim().toLowerCase();
  hit("login", email);
  const user = getDb().select().from(users).where(eq(users.email, email)).get();
  if (!(await checkPassword(password, user?.passwordHash)) || !user) {
    throw new AppError(401, "wrong_login", "That email and password don't match.");
  }
  clearLimit("login", email);
  return { userId: user.id };
}

export async function resetPassword(emailText: string, password: string): Promise<boolean> {
  const email = emailText.trim().toLowerCase();
  const user = getDb().select().from(users).where(eq(users.email, email)).get();
  if (!user) return false;
  const passwordHash = await hashPassword(password);
  write((tx) => tx.update(users).set({ passwordHash }).where(eq(users.id, user.id)).run());
  endAllSessions(user.id);
  clearLimit("login", email);
  return true;
}

export function updateBusiness(businessId: string, input: BusinessInput): Business {
  return write((tx) =>
    tx.update(businesses).set({ ...input, setupDone: true }).where(eq(businesses.id, businessId)).returning().get(),
  );
}

/** What the phone is allowed to keep about the business. */
export function businessView(business: Business) {
  const { name, phone, currency, taxMode, taxName, taxRateMilliPct, defaultMarkupMilliPct, linkDays, isDemo, setupDone } = business;
  return { name, phone, currency, taxMode, taxName, taxRateMilliPct, defaultMarkupMilliPct, linkDays, isDemo, setupDone };
}
export type BusinessView = ReturnType<typeof businessView>;
