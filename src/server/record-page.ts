import "server-only";
import { asc, eq } from "drizzle-orm";
import { getDb } from "./db";
import { notFound } from "./errors";
import { getExtra, versionsOf } from "./extras";
import { decisionOf, decisionView, recordOf } from "./records";
import { versionPhotos } from "./schema";

/** One signed or declined version, as it was. Without a number it is the newest one that has an answer. */
export function recordPage(businessId: string, extraId: string, number?: number) {
  const tx = getDb();
  const extra = getExtra(businessId, extraId, tx);
  const versions = versionsOf(tx, extraId);
  const version = versions.findLast((v) => (number === undefined || v.number === number) && decisionOf(tx, v.id));
  if (!version) throw notFound();
  const inForce = versions.find((v) => v.id === extra.currentApprovedVersionId);
  return {
    record: recordOf(version),
    decision: decisionView(decisionOf(tx, version.id)!),
    photoIds: tx
      .select()
      .from(versionPhotos)
      .where(eq(versionPhotos.versionId, version.id))
      .orderBy(asc(versionPhotos.position))
      .all()
      .map((photo) => photo.photoId),
    replacedBy: inForce && inForce.number > version.number ? inForce.number : null,
  };
}
