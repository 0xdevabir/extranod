import { sql } from "drizzle-orm";
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import type { TaxMode } from "@/lib/money";
import type { Decision, Reason, VersionStatus } from "@/lib/types";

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

export const extras = sqliteTable(
  "extras",
  {
    id: text("id").primaryKey(),
    businessId: text("business_id").notNull().references(() => businesses.id),
    jobId: text("job_id").notNull().references(() => jobs.id),
    /** Extra 1, 2, 3 on its job. Given by the server, because two phones may both be offline. */
    number: integer("number").notNull(),
    currentApprovedVersionId: text("current_approved_version_id"),
    billedMinor: integer("billed_minor").notNull().default(0),
    billedAt: text("billed_at"),
    riskStartedAt: text("risk_started_at"),
    riskDecidedBy: text("risk_decided_by"),
    /** Newest draft change received from the phone. */
    rev: integer("rev").notNull().default(0),
    /** The client answered by link and the owner hasn't looked yet. */
    unseenAnswer: flag("unseen_answer").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("extras_job_number").on(t.jobId, t.number), index("extras_business").on(t.businessId)],
);

export const extraVersions = sqliteTable(
  "extra_versions",
  {
    id: text("id").primaryKey(),
    extraId: text("extra_id").notNull().references(() => extras.id),
    number: integer("number").notNull(),
    status: text("status").$type<VersionStatus>().notNull().default("draft"),
    description: text("description").notNull().default(""),
    reason: text("reason").$type<Reason>().notNull(),
    addedDays: integer("added_days").notNull().default(0),
    currency: text("currency").notNull(),
    taxMode: text("tax_mode").$type<TaxMode>().notNull(),
    taxName: text("tax_name").notNull(),
    taxRateMilliPct: integer("tax_rate_milli_pct").notNull(),
    /** What the client may see. */
    linesJson: text("lines_json").notNull().default("[]"),
    /** Unit cost and markup. Never sent to the client. */
    internalJson: text("internal_json").notNull().default("[]"),
    /** The photos the draft wants, which may still be uploading. `version_photos` holds them once locked. */
    photoIdsJson: text("photo_ids_json").notNull().default("[]"),
    netMinor: integer("net_minor").notNull().default(0),
    taxMinor: integer("tax_minor").notNull().default(0),
    totalMinor: integer("total_minor").notNull().default(0),
    /** This version cancels an extra that was already signed. */
    cancels: flag("cancels").notNull().default(false),
    contentJson: text("content_json"),
    contentHash: text("content_hash"),
    lockedAt: text("locked_at"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("versions_extra_number").on(t.extraId, t.number)],
);

export const photos = sqliteTable(
  "photos",
  {
    id: text("id").primaryKey(),
    businessId: text("business_id").notNull().references(() => businesses.id),
    extraId: text("extra_id").notNull().references(() => extras.id),
    sourceSha256: text("source_sha256").notNull(),
    storedSha256: text("stored_sha256").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    bytes: integer("bytes").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("photos_extra").on(t.extraId), index("photos_business").on(t.businessId)],
);

export const versionPhotos = sqliteTable(
  "version_photos",
  {
    versionId: text("version_id").notNull().references(() => extraVersions.id),
    photoId: text("photo_id").notNull().references(() => photos.id),
    position: integer("position").notNull(),
  },
  (t) => [primaryKey({ columns: [t.versionId, t.position] }), index("version_photos_photo").on(t.photoId)],
);

export const savedItems = sqliteTable(
  "saved_items",
  {
    id: text("id").primaryKey(),
    businessId: text("business_id").notNull().references(() => businesses.id),
    name: text("name").notNull(),
    unit: text("unit").notNull(),
    unitPriceMinor: integer("unit_price_minor").notNull(),
    currency: text("currency").notNull(),
    kind: text("kind").$type<"labour" | "item">().notNull(),
    markupMilliPct: integer("markup_milli_pct").notNull().default(0),
    taxable: flag("taxable").notNull().default(true),
    useCount: integer("use_count").notNull().default(0),
    archivedAt: text("archived_at"),
    createdAt: createdAt(),
  },
  (t) => [index("saved_items_business").on(t.businessId, t.archivedAt)],
);

/** One answer per version, for good. Triggers stop it being changed or deleted. */
export const decisions = sqliteTable("decisions", {
  versionId: text("version_id").primaryKey().references(() => extraVersions.id),
  decision: text("decision").$type<Decision>().notNull(),
  declineReason: text("decline_reason"),
  signerName: text("signer_name").notNull(),
  signatureJson: text("signature_json"),
  signatureHash: text("signature_hash"),
  method: text("method").$type<"link" | "contractor_phone">().notNull(),
  statement: text("statement").notNull(),
  shownJobTotalMinor: integer("shown_job_total_minor").notNull(),
  /** The clock on the phone used to sign, which may be wrong. */
  deviceAt: text("device_at").notNull(),
  receivedAt: text("received_at").notNull(),
  recordHash: text("record_hash").notNull(),
});

/** What happened to an extra, in order. Each entry holds the hash of the one before it. */
export const extraEvents = sqliteTable(
  "extra_events",
  {
    extraId: text("extra_id").notNull().references(() => extras.id),
    seq: integer("seq").notNull(),
    type: text("type").notNull(),
    payloadJson: text("payload_json").notNull(),
    at: text("at").notNull(),
    prevHash: text("prev_hash").notNull(),
    hash: text("hash").notNull(),
  },
  (t) => [primaryKey({ columns: [t.extraId, t.seq] })],
);

/** A private link to one version. The link itself is never stored, only a fingerprint of it. */
export const approvalLinks = sqliteTable(
  "approval_links",
  {
    id: text("id").primaryKey(),
    versionId: text("version_id").notNull().references(() => extraVersions.id),
    nonce: text("nonce").notNull(),
    tokenHash: text("token_hash").notNull(),
    createdAt: createdAt(),
    expiresAt: text("expires_at").notNull(),
    revokedAt: text("revoked_at"),
    /** When the page had really been looked at. Fetching it isn't enough. */
    firstSeenAt: text("first_seen_at"),
    /** Set once there is an answer. Until then the link opens the client's own copy. */
    viewUntil: text("view_until"),
  },
  (t) => [uniqueIndex("links_token").on(t.tokenHash), index("links_version").on(t.versionId)],
);

export const questions = sqliteTable(
  "questions",
  {
    id: text("id").primaryKey(),
    linkId: text("link_id").notNull().references(() => approvalLinks.id),
    versionId: text("version_id").notNull().references(() => extraVersions.id),
    body: text("body").notNull(),
    askedAt: text("asked_at").notNull(),
    answer: text("answer"),
    answeredAt: text("answered_at"),
  },
  (t) => [index("questions_version").on(t.versionId)],
);
