import "server-only";
import { and, eq, sql } from "drizzle-orm";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { MAX_PHOTOS } from "@/lib/draft";
import { getDb, write, type Db } from "./db";
import { dataDir } from "./env";
import { AppError, notFound } from "./errors";
import { extras, photos } from "./schema";

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const MAX_PIXELS = 40_000_000;
const MAX_PER_BUSINESS = 2_000;
const KEEP_UNUSED_MS = 7 * 24 * 60 * 60 * 1000;

export type Photo = typeof photos.$inferSelect;

/** Both ids are checked as UUIDs before they get here, so they are safe in a path. */
export function photoPath(businessId: string, id: string, size: "full" | "thumb" = "full"): string {
  return path.join(dataDir(), "photos", businessId, size === "thumb" ? `${id}-thumb.jpg` : `${id}.jpg`);
}

const wrongType = () =>
  new AppError(415, "photo_type", "That file isn't a photo we can use. Take it with the camera button instead.");

/** Looks at the bytes themselves. File names and Content-Type can say anything, and sharp would happily open an SVG. */
function looksLikePhoto(bytes: Buffer): boolean {
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return true;
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    // An animated PNG says so before its first picture.
    const firstPicture = bytes.indexOf("IDAT");
    return !bytes.subarray(0, firstPicture < 0 ? undefined : firstPicture).includes("acTL");
  }
  return bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP";
}

/** Re-encodes the photo upright. Everything else in the file, including GPS, is left behind. */
async function clean(bytes: Buffer) {
  if (!looksLikePhoto(bytes)) throw wrongType();
  const options = { limitInputPixels: MAX_PIXELS, failOn: "error" } as const;
  try {
    const meta = await sharp(bytes, options).metadata();
    if (!["jpeg", "png", "webp"].includes(meta.format ?? "") || (meta.pages ?? 1) > 1) throw wrongType();
    if ((meta.width ?? 0) * (meta.height ?? 0) > MAX_PIXELS) {
      throw new AppError(413, "photo_big", "That photo is too large. Take it again with the camera button.");
    }
    const resize = (size: number) => ({ width: size, height: size, fit: "inside", withoutEnlargement: true }) as const;
    const full = await sharp(bytes, options)
      .autoOrient()
      .resize(resize(2048))
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
    const thumb = await sharp(full.data).resize(resize(480)).jpeg({ quality: 76 }).toBuffer();
    return { full: full.data, thumb, width: full.info.width, height: full.info.height };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(422, "photo_broken", "That photo is damaged. Take it again.");
  }
}

const sha = (bytes: Buffer) => crypto.createHash("sha256").update(bytes).digest("hex");

function findExtra(businessId: string, id: string, tx: Db = getDb()) {
  const extra = tx.select().from(extras).where(and(eq(extras.id, id), eq(extras.businessId, businessId))).get();
  if (!extra) throw notFound();
  return extra;
}

/** The same photo sent twice gives the first result. A different photo under the same id is refused. */
function alreadyStored(tx: Db, businessId: string, extraId: string, id: string, source: string): Photo | null {
  const existing = tx.select().from(photos).where(eq(photos.id, id)).get();
  if (!existing) return null;
  if (existing.businessId !== businessId) throw notFound();
  if (existing.extraId !== extraId || existing.sourceSha256 !== source) {
    throw new AppError(409, "photo_changed", "A different photo was already saved here. Take this one again.");
  }
  return existing;
}

function checkRoom(tx: Db, businessId: string, extraId: string, id: string): void {
  const total = tx.select({ n: sql<number>`count(*)` }).from(photos).where(eq(photos.businessId, businessId)).get()!.n;
  if (total >= MAX_PER_BUSINESS) throw new AppError(409, "photos_full", "This account holds the most photos it can.");
  // The draft's own list is already limited to six, so anything on it may come in.
  const listed = tx.get<{ n: number }>(sql`
    select count(*) as n from extra_versions v, json_each(v.photo_ids_json) p
    where v.extra_id = ${extraId} and v.locked_at is null and p.value = ${id}`)!.n;
  if (listed) return;
  const loose = tx.get<{ n: number }>(sql`
    select count(*) as n from photos p where p.extra_id = ${extraId}
    and not exists (select 1 from version_photos vp where vp.photo_id = p.id)`)!.n;
  if (loose >= MAX_PHOTOS) throw new AppError(409, "photos_full", `An extra can have up to ${MAX_PHOTOS} photos.`);
}

export async function savePhoto(businessId: string, extraId: string, id: string, bytes: Buffer): Promise<Photo> {
  findExtra(businessId, extraId);
  const source = sha(bytes);
  const before = alreadyStored(getDb(), businessId, extraId, id, source);
  if (before) return before;
  checkRoom(getDb(), businessId, extraId, id);

  const cleaned = await clean(bytes);
  const [full, thumb] = [photoPath(businessId, id), photoPath(businessId, id, "thumb")];
  const temporary = [full, thumb].map((file) => `${file}.${crypto.randomBytes(6).toString("hex")}.tmp`) as [string, string];
  await fs.promises.mkdir(path.dirname(full), { recursive: true });
  try {
    await fs.promises.writeFile(temporary[0], cleaned.full);
    await fs.promises.writeFile(temporary[1], cleaned.thumb);
    return write((tx) => {
      // Checked again, because the same upload may have finished while this one was being cleaned.
      const meanwhile = alreadyStored(tx, businessId, extraId, id, source);
      if (meanwhile) return meanwhile;
      findExtra(businessId, extraId, tx);
      checkRoom(tx, businessId, extraId, id);
      fs.renameSync(temporary[0], full);
      fs.renameSync(temporary[1], thumb);
      return tx
        .insert(photos)
        .values({
          id, businessId, extraId, sourceSha256: source, storedSha256: sha(cleaned.full),
          width: cleaned.width, height: cleaned.height, bytes: cleaned.full.length,
        })
        .returning()
        .get();
    });
  } finally {
    for (const file of temporary) fs.rmSync(file, { force: true });
    removeUnusedPhotos();
  }
}

export function photoResponse(businessId: string, id: string, size: "full" | "thumb"): Response {
  let bytes: Buffer<ArrayBuffer>;
  try {
    bytes = fs.readFileSync(photoPath(businessId, id, size));
  } catch {
    throw notFound();
  }
  return new Response(bytes, {
    headers: { "Content-Type": "image/jpeg", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" },
  });
}

export function getPhoto(businessId: string, id: string): Photo {
  const photo = getDb().select().from(photos).where(and(eq(photos.id, id), eq(photos.businessId, businessId))).get();
  if (!photo) throw notFound();
  return photo;
}

export function deletePhotoFiles(businessId: string, id: string): void {
  fs.rmSync(photoPath(businessId, id), { force: true });
  fs.rmSync(photoPath(businessId, id, "thumb"), { force: true });
}

let lastSweep = 0;

/** Once an hour at most: removes photos no version has used for a week. */
export function removeUnusedPhotos(now = Date.now(), force = false): number {
  if (!force && now - lastSweep < 60 * 60 * 1000) return 0;
  lastSweep = now;
  const removed = write((tx) => {
    const cutoff = new Date(now - KEEP_UNUSED_MS).toISOString();
    const unused = tx.all<{ id: string; business_id: string }>(sql`
      select id, business_id from photos p where p.created_at < ${cutoff}
      and not exists (select 1 from version_photos vp where vp.photo_id = p.id)
      and not exists (select 1 from extra_versions v, json_each(v.photo_ids_json) j where v.extra_id = p.extra_id and j.value = p.id)`);
    for (const photo of unused) tx.delete(photos).where(eq(photos.id, photo.id)).run();
    return unused;
  });
  for (const photo of removed) deletePhotoFiles(photo.business_id, photo.id);
  return removed.length;
}
