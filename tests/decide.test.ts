import { beforeAll, describe, expect, it } from "vitest";
import { PATCH as patchJob } from "@/app/api/jobs/[id]/route";
import { canonicalJson } from "@/lib/canonical";
import { newId } from "@/lib/id";
import { signatureProblem, strokePath } from "@/lib/signature";
import { getDb, getSqlite } from "@/server/db";
import { chainHolds, eventsOf } from "@/server/events";
import { decisionOf, recordOf } from "@/server/records";
import { versionsOf } from "@/server/extras";
import { addPhoto, boot, ctx, decideBody, draftBody, makeAccount, makeJob, req, scribble, sync, type Account } from "./helpers";

let owner: Account;
beforeAll(async () => {
  owner = await makeAccount();
});
const extraOf = async (id: string) => (await boot(owner)).extras.find((e) => e.id === id)!;
const json = async (response: Response) => (await response.json()) as Record<string, unknown> & { error?: { code: string } };

async function signed(over: Record<string, unknown> = {}) {
  const draft = draftBody(await makeJob(owner));
  await sync(owner, { ...draft, content: { ...draft.content, photoIds: [] } });
  draft.content.photoIds = [await addPhoto(owner, draft.extraId), await addPhoto(owner, draft.extraId, "#222")];
  await sync(owner, { ...draft, rev: 2 });
  const body = decideBody(draft, over);
  const response = await sync(owner, body);
  return { draft, body, response };
}

describe("writing content down for its fingerprint", () => {
  it("does not depend on key order or how accents are typed", () => {
    expect(canonicalJson({ b: [1, null, true], a: "e\u0301" })).toBe(canonicalJson({ a: "\u00e9", b: [1, null, true] }));
    expect(canonicalJson({ b: 1, a: undefined })).toBe('{"b":1}');
    expect(() => canonicalJson(1.5)).toThrow();
    expect(() => canonicalJson(new Date())).toThrow();
  });
  it("refuses a dot as a signature and draws a real one from whole numbers", () => {
    expect(signatureProblem([])).toMatch(/Sign in the box/);
    expect(signatureProblem([[[5, 5]]])).toMatch(/too small/);
    expect(signatureProblem([Array.from({ length: 30 }, (): [number, number] => [500, 500])])).toMatch(/too small/);
    expect(signatureProblem(scribble.strokes)).toBeNull();
    expect(strokePath([[0, 0], [1000, 1000]])).toBe("M0 0L1000 400");
  });
});

describe("signing on the contractor's phone", () => {
  it("locks exactly what was shown and is safe to send twice", async () => {
    const { draft, body, response } = await signed();
    expect(await json(response)).toEqual({ outcome: "saved", decision: "approved", versionId: draft.versionId });
    expect(await json(await sync(owner, body))).toMatchObject({ outcome: "saved" });

    const extra = await extraOf(draft.extraId);
    expect(extra.latest.status).toBe("approved");
    expect(extra.approved).toMatchObject({ number: 1, totalMinor: 12_000, addedDays: 1 });
    const [version, ...rest] = versionsOf(getDb(), draft.extraId);
    expect(rest).toHaveLength(0);
    const record = recordOf(version!);
    expect(record).toMatchObject({ extraNumber: 1, versionNumber: 1, totalMinor: 12_000, clientName: "Anna", replaces: null });
    expect(record.photos).toHaveLength(2);
    expect(JSON.stringify(record)).not.toMatch(/unitMinor|markup/);
    expect(decisionOf(getDb(), version!.id)).toMatchObject({ method: "contractor_phone", signerName: "Anna Kowalska", shownJobTotalMinor: 1_212_000 });
    const events = eventsOf(getDb(), draft.extraId);
    expect(events.map((e) => e.type)).toEqual(["locked", "approved"]);
    expect(chainHolds(events)).toBe(true);
    expect(chainHolds(events.map((e, i) => (i ? e : { ...e, payloadJson: "{}" })))).toBe(false);
  });

  it("declines without a signature, and a new version can follow", async () => {
    const { draft } = await signed({ decision: "declined", signature: null, declineReason: "Too much" });
    expect((await extraOf(draft.extraId)).latest.status).toBe("declined");
    const second = { ...draft, versionId: newId(), rev: 3 };
    expect(await json(await sync(owner, second))).toEqual({ number: 1, versionId: second.versionId });
    expect(versionsOf(getDb(), draft.extraId).map((v) => v.status)).toEqual(["superseded", "draft"]);
    // Dropping the draft puts the refusal back.
    await sync(owner, { type: "discard_draft", extraId: draft.extraId });
    expect(versionsOf(getDb(), draft.extraId).map((v) => v.status)).toEqual(["declined"]);
  });

  it("refuses a tiny scribble, a missing signature, a short name and a price that doesn't add up", async () => {
    const draft = draftBody(await makeJob(owner));
    await sync(owner, draft);
    for (const over of [{ signature: null }, { signature: { kind: "drawn", strokes: [[[1, 1]]] } }, { signerName: " A " }, { signature: { kind: "drawn", strokes: [[[0.5, 2000]]] } }]) {
      expect((await sync(owner, decideBody(draft, over))).status).toBe(422);
    }
    expect((await json(await sync(owner, decideBody(draft, {}, { totalMinor: 1 })))).error?.code).toBe("totals");
    expect((await extraOf(draft.extraId)).latest.status).toBe("draft");
  });

  it("will not lock while a photo is still missing", async () => {
    const draft = draftBody(await makeJob(owner), { photoIds: [newId()] });
    await sync(owner, draft);
    expect((await json(await sync(owner, decideBody(draft)))).error?.code).toBe("photos_missing");
    expect((await extraOf(draft.extraId)).latest.status).toBe("draft");
  });

  it("keeps the first of two answers and writes the second in the history", async () => {
    const { draft, body } = await signed();
    const second = { ...body, opId: newId(), decision: "declined", signature: null, deviceAt: "2027-01-05T11:00:00.000Z" };
    for (let i = 0; i < 2; i++) {
      expect(await json(await sync(owner, second))).toMatchObject({ outcome: "already_answered", decision: "approved" });
    }
    expect((await extraOf(draft.extraId)).latest.status).toBe("approved");
    expect(eventsOf(getDb(), draft.extraId).filter((e) => e.type === "late_answer")).toHaveLength(1);
  });

  it("makes a signature given on older content its own version", async () => {
    const { draft } = await signed();
    const line = draft.content.lines[0]!;
    const older = { ...draft, content: { ...draft.content, lines: [{ ...line, unitMinor: 20_000 }] } };
    const late = decideBody(older, {}, { netMinor: 20_000, taxMinor: 4_000, totalMinor: 24_000 });
    const first = await json(await sync(owner, late));
    expect(first).toMatchObject({ outcome: "saved" });
    expect(await json(await sync(owner, late))).toEqual(first);
    expect((await extraOf(draft.extraId)).approved).toMatchObject({ number: 2, totalMinor: 24_000 });
    expect(versionsOf(getDb(), draft.extraId)).toHaveLength(2);
  });

  it("belongs to its owner only", async () => {
    const other = await makeAccount("Other Ltd");
    const draft = draftBody(await makeJob(owner));
    await sync(owner, draft);
    expect((await sync(other, decideBody(draft))).status).toBe(404);
  });
});

describe("cancelling a signed extra", () => {
  it("needs a signed version first, and takes its price off once signed", async () => {
    const { draft } = await signed();
    const empty = { ...draft.content, description: "Cancelled: Move the drain", lines: [], addedDays: 0, photoIds: [] };
    const cancel = { ...draft, versionId: newId(), rev: 3, cancels: true, content: empty };
    expect((await sync(owner, { ...cancel, content: { ...empty, addedDays: 2 } })).status).toBe(422);
    expect((await sync(owner, cancel)).ok).toBe(true);
    expect((await extraOf(draft.extraId)).approved?.totalMinor).toBe(12_000);
    const body = decideBody({ ...draft, versionId: cancel.versionId, content: empty }, { cancels: true }, { netMinor: 0, taxMinor: 0, totalMinor: 0, jobTotalMinor: 1_200_000 });
    expect((await sync(owner, body)).ok).toBe(true);
    expect((await extraOf(draft.extraId)).approved).toMatchObject({ number: 2, totalMinor: 0, addedDays: 0 });

    const fresh = draftBody(await makeJob(owner));
    expect((await sync(owner, { ...fresh, cancels: true, content: { ...empty } })).status).toBe(409);
  });
});

describe("a locked record", () => {
  it("cannot be changed or deleted, even with raw SQL", async () => {
    const { draft } = await signed();
    const db = getSqlite();
    const v = `'${draft.versionId}'`;
    const p = `'${draft.content.photoIds[0]}'`;
    const x = `'${draft.extraId}'`;
    const attempts = [
      `UPDATE extra_versions SET total_minor = 1 WHERE id = ${v}`,
      `UPDATE extra_versions SET description = 'x' WHERE id = ${v}`,
      `UPDATE extra_versions SET lines_json = '[]' WHERE id = ${v}`,
      `UPDATE extra_versions SET content_json = '{}', content_hash = 'x' WHERE id = ${v}`,
      `UPDATE extra_versions SET locked_at = NULL WHERE id = ${v}`,
      `UPDATE extra_versions SET status = 'declined' WHERE id = ${v}`,
      `DELETE FROM extra_versions WHERE id = ${v}`,
      `INSERT INTO version_photos (version_id, photo_id, position) VALUES (${v}, ${p}, 9)`,
      `UPDATE version_photos SET position = 5 WHERE version_id = ${v}`,
      `DELETE FROM version_photos WHERE version_id = ${v}`,
      `UPDATE photos SET stored_sha256 = 'x' WHERE id = ${p}`,
      `DELETE FROM photos WHERE id = ${p}`,
      `UPDATE decisions SET signer_name = 'x' WHERE version_id = ${v}`,
      `DELETE FROM decisions WHERE version_id = ${v}`,
      `UPDATE extra_events SET payload_json = '{}' WHERE extra_id = ${x}`,
      `DELETE FROM extra_events WHERE extra_id = ${x}`,
      `DELETE FROM extras WHERE id = ${x}`,
    ];
    const before = JSON.stringify([versionsOf(getDb(), draft.extraId), eventsOf(getDb(), draft.extraId)]);
    for (const sql of attempts) expect(() => db.exec(sql), sql).toThrow();
    // The foreign key is what protects the extra itself, so replacing the row must fail too.
    expect(JSON.stringify([versionsOf(getDb(), draft.extraId), eventsOf(getDb(), draft.extraId)])).toBe(before);
  });

  it("cannot be marked approved without a signature", async () => {
    const draft = draftBody(await makeJob(owner));
    await sync(owner, draft);
    expect(() => getSqlite().exec(`UPDATE extra_versions SET status = 'approved' WHERE id = '${draft.versionId}'`)).toThrow(/signed approval/);
  });

  it("fixes the job's original price once something is signed", async () => {
    const { draft } = await signed();
    const change = (body: object) => patchJob(req("/api/jobs/x", { method: "PATCH", cookie: owner.cookie, body }), ctx({ id: draft.jobId }));
    expect((await change({ originalMinor: 1 })).status).toBe(409);
    expect((await change({ name: "Upstairs bathroom" })).ok).toBe(true);
  });
});
