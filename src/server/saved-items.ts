import "server-only";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { SavedItemInput, SavedItemPatch } from "@/lib/schemas";
import { getDb, write } from "./db";
import { AppError, notFound } from "./errors";
import { businesses, savedItems } from "./schema";

const MAX_ITEMS = 200;

export function listSavedItems(businessId: string) {
  return getDb()
    .select()
    .from(savedItems)
    .where(and(eq(savedItems.businessId, businessId), isNull(savedItems.archivedAt)))
    .orderBy(desc(savedItems.useCount), savedItems.createdAt)
    .all()
    .map(savedItemView);
}

export function createSavedItem(businessId: string, { currency, ...input }: SavedItemInput) {
  return write((tx) => {
    const existing = tx.select().from(savedItems).where(eq(savedItems.id, input.id)).get();
    if (existing) {
      if (existing.businessId !== businessId) throw notFound();
      return savedItemView(existing);
    }
    const { n } = tx.select({ n: sql<number>`count(*)` }).from(savedItems).where(and(eq(savedItems.businessId, businessId), isNull(savedItems.archivedAt))).get()!;
    if (n >= MAX_ITEMS) {
      throw new AppError(409, "items_full", `You can keep ${MAX_ITEMS} quick prices. Remove one first.`);
    }
    const business = tx.select().from(businesses).where(eq(businesses.id, businessId)).get()!;
    return savedItemView(tx.insert(savedItems).values({ ...input, businessId, currency: currency ?? business.currency }).returning().get());
  });
}

export function updateSavedItem(businessId: string, id: string, { archived, used, ...fields }: SavedItemPatch) {
  return write((tx) => {
    const mine = and(eq(savedItems.id, id), eq(savedItems.businessId, businessId));
    const item = tx.select().from(savedItems).where(mine).get();
    if (!item) throw notFound();
    const change = {
      ...fields,
      ...(archived !== undefined && { archivedAt: archived ? new Date().toISOString() : null }),
      useCount: item.useCount + (used ? 1 : 0),
    };
    return savedItemView(tx.update(savedItems).set(change).where(mine).returning().get());
  });
}

function savedItemView(item: typeof savedItems.$inferSelect) {
  const { id, name, unit, unitPriceMinor, currency, kind, markupMilliPct, taxable } = item;
  return { id, name, unit, unitPriceMinor, currency, kind, markupMilliPct, taxable };
}
export type SavedItem = ReturnType<typeof savedItemView>;
