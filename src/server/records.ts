import "server-only";
import { and, eq, gt, inArray, isNull } from "drizzle-orm";
import type { z } from "zod";
import { canonicalJson } from "@/lib/canonical";
import { titleOf, type DraftContent } from "@/lib/draft";
import { jobTotals } from "@/lib/ledger";
import { statementFor, type RecordContent } from "@/lib/record";
import type { decideInput } from "@/lib/schemas";
import type { Signature } from "@/lib/signature";
import type { Decision } from "@/lib/types";
import { sha256 } from "./auth";
import { write, type Db } from "./db";
import { AppError } from "./errors";
import { addEvent, eventsOf } from "./events";
import { contentOf, getExtra, insertVersion, retire, versionFields, versionsOf, type Extra, type Version } from "./extras";
import { getJob, nowIso, type Job } from "./jobs";
import { approvalLinks, businesses, decisions, extras, extraVersions, photos, versionPhotos } from "./schema";

export type DecisionRow = typeof decisions.$inferSelect;
type Around = Pick<RecordContent, "businessName" | "businessPhone" | "jobName" | "clientName">;

export const decisionOf = (tx: Db, versionId: string) => tx.select().from(decisions).where(eq(decisions.versionId, versionId)).get();
export const recordOf = (version: Version) => JSON.parse(version.contentJson!) as RecordContent;

/** An answer as pages show it. */
export function decisionView(row: DecisionRow) {
  const { decision, declineReason, signerName, method, statement, shownJobTotalMinor, deviceAt, receivedAt, recordHash } = row;
  const signature = row.signatureJson ? (JSON.parse(row.signatureJson) as Signature) : null;
  return { decision, declineReason, signerName, method, statement, shownJobTotalMinor, deviceAt, receivedAt, recordHash, signature };
}
export type DecisionView = ReturnType<typeof decisionView>;

export function aroundOf(tx: Db, job: Job): Around {
  const business = tx.select().from(businesses).where(eq(businesses.id, job.businessId)).get()!;
  return { businessName: business.name, businessPhone: business.phone, jobName: job.name, clientName: job.clientName };
}

/** How long a client can open their own copy after answering. */
export const COPY_DAYS = 90;
export const daysFromNow = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

/** The job's price right now, from what clients have signed. */
export function approvedJobTotal(tx: Db, job: Job): number {
  const rows = tx
    .select({ totalMinor: extraVersions.totalMinor, addedDays: extraVersions.addedDays })
    .from(extras)
    .innerJoin(extraVersions, eq(extraVersions.id, extras.currentApprovedVersionId))
    .where(eq(extras.jobId, job.id))
    .all();
  return jobTotals(
    job,
    rows.map((approved) => ({ approved, latest: { status: "approved", totalMinor: approved.totalMinor }, ownRisk: false, billedMinor: 0 })),
  ).newTotalMinor;
}

/** Freezes a draft exactly as the client is shown it. From here on the database refuses any change to it. */
export function lockVersion(tx: Db, extra: Extra, versionId: string, around: Around): Version {
  const version = tx.select().from(extraVersions).where(eq(extraVersions.id, versionId)).get()!;
  if (version.lockedAt) return version;
  const ids = JSON.parse(version.photoIdsJson) as string[];
  const found = ids.length ? tx.select().from(photos).where(and(eq(photos.extraId, extra.id), inArray(photos.id, ids))).all() : [];
  if (found.length !== ids.length) {
    throw new AppError(409, "photos_missing", "A photo on this extra hasn't arrived yet. Keep ExtraNod open and try again.");
  }
  const chosen = ids.map((id) => found.find((photo) => photo.id === id)!);
  chosen.forEach((photo, i) => tx.insert(versionPhotos).values({ versionId, photoId: photo.id, position: i + 1 }).run());

  const before = extra.currentApprovedVersionId
    ? tx.select().from(extraVersions).where(eq(extraVersions.id, extra.currentApprovedVersionId)).get()
    : undefined;
  const content: RecordContent = {
    schema: 1,
    versionId,
    extraNumber: extra.number,
    versionNumber: version.number,
    cancels: version.cancels,
    businessName: around.businessName,
    businessPhone: around.businessPhone,
    jobName: around.jobName,
    clientName: around.clientName,
    description: titleOf(contentOf(version)),
    reason: version.reason,
    addedDays: version.addedDays,
    currency: version.currency,
    taxMode: version.taxMode,
    taxName: version.taxName,
    taxRateMilliPct: version.taxRateMilliPct,
    lines: JSON.parse(version.linesJson),
    netMinor: version.netMinor,
    taxMinor: version.taxMinor,
    totalMinor: version.totalMinor,
    photos: chosen.map((photo, i) => ({ position: i + 1, storedSha256: photo.storedSha256 })),
    replaces: before ? { number: before.number, totalMinor: before.totalMinor, addedDays: before.addedDays } : null,
  };
  const contentJson = canonicalJson(content);
  const locked = tx
    .update(extraVersions)
    .set({ contentJson, contentHash: sha256(contentJson), lockedAt: nowIso(), status: "sent" })
    .where(eq(extraVersions.id, versionId))
    .returning()
    .get();
  addEvent(tx, extra.id, "locked", { version: version.number, contentHash: locked.contentHash! });
  return locked;
}

/** The parts of an answer the fingerprint covers, on top of the content the client saw. */
export function recordHashOf(contentHash: string, d: Omit<DecisionRow, "recordHash" | "versionId" | "signatureJson">): string {
  const { decision, declineReason, signerName, signatureHash, method, statement, shownJobTotalMinor, deviceAt, receivedAt } = d;
  return sha256(
    canonicalJson({ contentHash, decision, declineReason, signerName, signatureHash, method, statement, shownJobTotalMinor, deviceAt, receivedAt }),
  );
}

export type Answer = {
  decision: Decision;
  declineReason: string | null;
  signerName: string;
  signature: Signature | null;
  method: DecisionRow["method"];
  shownJobTotalMinor: number;
  deviceAt: string;
};

/** Puts an extra under "Needs you" until the owner opens it. */
const needsLook = (tx: Db, extraId: string) => tx.update(extras).set({ unseenAnswer: true }).where(eq(extras.id, extraId)).run();

/** Stores the one answer a version can have, moves the job total and writes the history, all together. */
export function storeDecision(tx: Db, extra: Extra, version: Version, answer: Answer): DecisionRow {
  const { signature, ...rest } = answer;
  const row = {
    ...rest,
    signatureHash: signature ? sha256(canonicalJson(signature)) : null,
    statement: statementFor(answer.decision, version.cancels),
    receivedAt: nowIso(),
  };
  const recordHash = recordHashOf(version.contentHash!, row);
  const stored = tx
    .insert(decisions)
    .values({ ...row, versionId: version.id, signatureJson: signature ? canonicalJson(signature) : null, recordHash })
    .returning()
    .get();
  tx.update(extraVersions).set({ status: answer.decision }).where(eq(extraVersions.id, version.id)).run();
  if (answer.decision === "approved") {
    tx.update(extras).set({ currentApprovedVersionId: version.id }).where(eq(extras.id, extra.id)).run();
  }
  // A link that was open now shows the client their own copy.
  tx.update(approvalLinks)
    .set({ viewUntil: daysFromNow(COPY_DAYS) })
    .where(and(eq(approvalLinks.versionId, version.id), isNull(approvalLinks.revokedAt), gt(approvalLinks.expiresAt, nowIso())))
    .run();
  if (answer.method === "link") needsLook(tx, extra.id);
  addEvent(tx, extra.id, answer.decision, { version: version.number, by: answer.signerName, method: answer.method, recordHash });
  return stored;
}

/** Two versions a client could not tell apart. Cost and markup may differ. */
function sameToClient(a: DraftContent, fields: ReturnType<typeof versionFields>, version: Version): boolean {
  const view = (title: string, v: ReturnType<typeof versionFields> | Version) =>
    canonicalJson({
      title,
      ...Object.fromEntries(
        (["reason", "addedDays", "currency", "taxMode", "taxName", "taxRateMilliPct", "linesJson", "photoIdsJson", "netMinor", "taxMinor", "totalMinor"] as const).map(
          (key) => [key, v[key]],
        ),
      ),
    });
  return view(titleOf(a), fields) === view(titleOf(contentOf(version)), version);
}

export type DecideResult = { outcome: "saved" | "already_answered"; decision: Decision; versionId: string };

/**
 * A signature given on the contractor's phone, perhaps hours ago without signal. It carries everything
 * the client was shown, so it still counts if the extra was changed or sent from somewhere else meanwhile.
 */
export function decideOnPhone(businessId: string, input: z.output<typeof decideInput>): DecideResult {
  return write((tx) => {
    const extra = getExtra(businessId, input.extraId, tx);
    const job = getJob(businessId, extra.jobId, tx);
    const { content, shown } = input;

    const repeat = eventsOf(tx, extra.id).find((event) => (JSON.parse(event.payloadJson) as { opId?: string }).opId === input.opId);
    if (repeat) {
      const { result } = JSON.parse(repeat.payloadJson) as { result: string };
      return JSON.parse(result) as DecideResult;
    }
    const finish = (type: "late_answer" | "offline_overlap" | null, result: DecideResult, payload: Record<string, string | number> = {}) => {
      if (type) {
        addEvent(tx, extra.id, type, { ...payload, opId: input.opId, result: JSON.stringify(result) });
        needsLook(tx, extra.id);
      }
      return result;
    };

    if (!content.money || content.money.currency !== job.currency) {
      throw new AppError(409, "currency", "This extra is priced in a different currency from its job, so it can't be saved.");
    }
    const fields = versionFields(content, content.money, input.cancels);
    if (fields.netMinor !== shown.netMinor || fields.taxMinor !== shown.taxMinor || fields.totalMinor !== shown.totalMinor) {
      throw new AppError(409, "totals", "The price the client saw doesn't add up the same way here, so it can't be saved.");
    }

    if (input.cancels && !extra.currentApprovedVersionId) throw new AppError(409, "nothing_to_cancel", "There is no signed version to cancel.");

    const versions = versionsOf(tx, extra.id);
    const latest = versions.at(-1)!;
    const target = versions.find((v) => v.id === input.versionId);
    const same = !!target && target.cancels === input.cancels && sameToClient(content, fields, target);
    const decided = target && decisionOf(tx, target.id);
    if (decided && same) {
      const result = { outcome: decided.deviceAt === input.deviceAt ? "saved" : "already_answered", decision: decided.decision, versionId: target.id } as const;
      if (result.outcome === "saved") return result;
      return finish("late_answer", result, { version: target.number, by: input.signerName, said: input.decision, deviceAt: input.deviceAt });
    }

    let versionId: string;
    let overlap = false;
    if (target && target.id === latest.id && !target.lockedAt) {
      // The signed content wins over a draft saved from another phone.
      tx.update(extraVersions).set(fields).where(eq(extraVersions.id, target.id)).run();
      versionId = target.id;
    } else if (target && target.id === latest.id && target.status === "sent" && same) {
      versionId = target.id;
    } else {
      overlap = !!target || !latest.lockedAt;
      versionId = target ? crypto.randomUUID() : input.versionId;
      retire(tx, latest);
      insertVersion(tx, extra, versionId, latest.number + 1, fields);
    }
    const locked = lockVersion(tx, extra, versionId, shown);
    storeDecision(tx, extra, locked, {
      decision: input.decision,
      declineReason: input.declineReason,
      signerName: input.signerName,
      signature: input.signature,
      method: "contractor_phone",
      shownJobTotalMinor: shown.jobTotalMinor,
      deviceAt: input.deviceAt,
    });
    return finish(overlap ? "offline_overlap" : null, { outcome: "saved", decision: input.decision, versionId }, { version: locked.number });
  });
}
