import "server-only";
import { asc, eq } from "drizzle-orm";
import crypto from "node:crypto";
import fs from "node:fs";
import { canonicalJson } from "@/lib/canonical";
import { sha256 } from "./auth";
import { getDb, type Db } from "./db";
import { chainHolds, eventsOf, type ExtraEvent } from "./events";
import { getExtra, versionsOf, type Version } from "./extras";
import { photoPath } from "./photos";
import { decisionOf, recordHashOf, recordOf, type DecisionRow } from "./records";
import { versionPhotos } from "./schema";

export type CheckPart = { name: string; problem: string | null };
export type VersionCheck = { number: number; ok: boolean; recordHash: string; parts: CheckPart[] };
export type RecordCheck = { ok: boolean; versions: VersionCheck[]; history: CheckPart };

function photoProblem(businessId: string, id: string | undefined, expected: string): string | null {
  if (!id) return "is missing";
  try {
    const found = crypto.createHash("sha256").update(fs.readFileSync(photoPath(businessId, id))).digest("hex");
    return found === expected ? null : "has been changed";
  } catch {
    return "is missing";
  }
}

/** The job total is added up from these columns, so they have to say the same as the text the client signed. */
function columnsAgree(version: Version): boolean {
  const { netMinor, taxMinor, totalMinor, addedDays, currency, cancels, lines } = recordOf(version);
  return (
    canonicalJson({ netMinor, taxMinor, totalMinor, addedDays, currency, cancels, lines }) ===
    canonicalJson({
      netMinor: version.netMinor,
      taxMinor: version.taxMinor,
      totalMinor: version.totalMinor,
      addedDays: version.addedDays,
      currency: version.currency,
      cancels: version.cancels,
      lines: JSON.parse(version.linesJson),
    })
  );
}

function checkVersion(tx: Db, businessId: string, version: Version, decision: DecisionRow): VersionCheck {
  const { recordHash, signatureJson, signatureHash } = decision;
  const photoIds = tx.select().from(versionPhotos).where(eq(versionPhotos.versionId, version.id)).orderBy(asc(versionPhotos.position)).all();
  const contentHolds = sha256(version.contentJson!) === version.contentHash && columnsAgree(version);
  const signatureHolds = (signatureJson === null ? null : sha256(signatureJson)) === signatureHash;
  const parts: CheckPart[] = [
    { name: "The work, price and days", problem: contentHolds ? null : "have been changed" },
    ...recordOf(version).photos.map(({ position, storedSha256 }) => ({
      name: `Photo ${position}`,
      problem: photoProblem(businessId, photoIds.find((photo) => photo.position === position)?.photoId, storedSha256),
    })),
    ...(signatureHash || signatureJson ? [{ name: "The signature", problem: signatureHolds ? null : "has been changed" }] : []),
    {
      name: "The name, answer and times",
      problem: recordHashOf(version.contentHash!, decision) === recordHash ? null : "don't match the fingerprint",
    },
  ];
  return { number: version.number, ok: parts.every((part) => !part.problem), recordHash, parts };
}

/** Each answer is also written in the history, so neither can be taken away or swapped without the other showing it. */
function historyHolds(events: ExtraEvent[], answered: { version: Version; decision: DecisionRow }[]): boolean {
  const told = events
    .filter(({ type }) => type === "approved" || type === "declined")
    .map(({ type, payloadJson }) => `${type} ${(JSON.parse(payloadJson) as { recordHash: string }).recordHash}`);
  const stored = answered.map(({ decision }) => `${decision.decision} ${decision.recordHash}`);
  return chainHolds(events) && told.sort().join() === stored.sort().join();
}

/** Works every fingerprint out again from what is stored now, the photo files included. */
export function checkRecord(businessId: string, extraId: string): RecordCheck {
  const tx = getDb();
  getExtra(businessId, extraId, tx);
  const answered = versionsOf(tx, extraId).flatMap((version) => {
    const decision = decisionOf(tx, version.id);
    return decision ? [{ version, decision }] : [];
  });
  const versions = answered.map(({ version, decision }) => checkVersion(tx, businessId, version, decision));
  const history = { name: "The history", problem: historyHolds(eventsOf(tx, extraId), answered) ? null : "has been changed" };
  return { ok: !history.problem && versions.every((version) => version.ok), versions, history };
}
