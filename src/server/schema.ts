import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import type { TaxMode } from "@/lib/money";

const createdAt = () => text("created_at").notNull().default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`);
const flag = (name: string) => integer(name, { mode: "boolean" });

export const rateLimits = sqliteTable("rate_limits", {
  key: text("key").primaryKey(),
  windowStart: integer("window_start").notNull(),
  count: integer("count").notNull(),
});

export const businesses = sqliteTable("businesses", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  phone: text("phone"),
  currency: text("currency").notNull(),
  taxMode: text("tax_mode").$type<TaxMode>().notNull(),
  taxName: text("tax_name").notNull(),
  taxRateMilliPct: integer("tax_rate_milli_pct").notNull(),
  defaultMarkupMilliPct: integer("default_markup_milli_pct").notNull(),
  linkDays: integer("link_days").notNull(),
  isDemo: flag("is_demo").notNull().default(false),
  setupDone: flag("setup_done").notNull().default(false),
  createdAt: createdAt(),
});

export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey(),
    businessId: text("business_id").notNull().references(() => businesses.id),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("users_email").on(t.email)],
);

export const sessions = sqliteTable(
  "sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: text("user_id").notNull().references(() => users.id),
    expiresAt: integer("expires_at").notNull(),
  },
  (t) => [index("sessions_user").on(t.userId)],
);

export const jobs = sqliteTable(
  "jobs",
  {
    id: text("id").primaryKey(),
    businessId: text("business_id").notNull().references(() => businesses.id),
    name: text("name").notNull(),
    clientName: text("client_name"),
    address: text("address"),
    currency: text("currency").notNull(),
    originalMinor: integer("original_minor").notNull(),
    plannedFinish: text("planned_finish"),
    archivedAt: text("archived_at"),
    lastUsedAt: text("last_used_at").notNull(),
    nextExtraNo: integer("next_extra_no").notNull().default(1),
    createdAt: createdAt(),
  },
  (t) => [index("jobs_business").on(t.businessId, t.archivedAt)],
);
