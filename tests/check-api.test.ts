import fs from "node:fs";
import { beforeEach, expect, it } from "vitest";
import { GET as checkRoute } from "@/app/api/extras/[id]/check/route";
import { newId } from "@/lib/id";
import type { RecordCheck } from "@/server/check";
import { getDb, getSqlite } from "@/server/db";
import { photoPath } from "@/server/photos";
import { recordPage } from "@/server/record-page";
import { rateLimits } from "@/server/schema";
import { jobSummary } from "@/server/summary";
import { addPhoto, businessIdOf, ctx, decideBody, draftBody, makeAccount, makeJob, req, sync, type Account } from "./helpers";

beforeEach(() => {
  getDb().delete(rateLimits).run();
});

async function ok(response: Response) {
  if (!response.ok) throw new Error(await response.text());
}

/** One extra with two photos, signed on the contractor's phone. */
async function signedExtra(owner: Account, over: Record<string, unknown> = {}) {
  const jobId = await makeJob(owner);
  const draft = draftBody(jobId);
  await ok(await sync(owner, draft));
  draft.content.photoIds = [await addPhoto(owner, draft.extraId), await addPhoto(owner, draft.extraId, "#a33")];
  draft.rev = 2;
  await ok(await sync(owner, draft));
  await ok(await sync(owner, decideBody(draft, over)));
  return { jobId, draft };
}

async function check(owner: Account, id: string): Promise<{ ok: boolean; problems: string[] }> {
  const response = await checkRoute(req(`/api/extras/${id}/check`, { cookie: owner.cookie }), ctx({ id }));
  await ok(response.clone());
  const result = (await response.json()) as RecordCheck;
  return { ok: result.ok, problems: [...result.versions.flatMap((version) => version.parts), result.history].filter((part) => part.problem).map((part) => `${part.name} ${part.problem}`) };
}

/** What somebody with the database file could do: take the locks off, change a row, put the locks back. */
function tamper(statement: string, ...values: unknown[]) {
  const db = getSqlite();
  const locks = db.prepare("select name, sql from sqlite_master where type = 'trigger'").all() as { name: string; sql: string }[];
  for (const lock of locks) db.exec(`drop trigger "${lock.name}"`);
  expect(db.prepare(statement).run(...values).changes).toBeGreaterThan(0);
  for (const lock of locks) db.exec(lock.sql);
}

it("an untouched record matches", async () => {
  const owner = await makeAccount();
  const { draft } = await signedExtra(owner);
  expect(await check(owner, draft.extraId)).toEqual({ ok: true, problems: [] });
});

it("a changed photo file and a missing one are each named", async () => {
  const owner = await makeAccount();
  const { draft } = await signedExtra(owner);
  const [first, second] = draft.content.photoIds.map((id) => photoPath(businessIdOf(owner), id));
  fs.appendFileSync(first!, "x");
  expect(await check(owner, draft.extraId)).toEqual({ ok: false, problems: ["Photo 1 has been changed"] });
  fs.rmSync(second!);
  expect((await check(owner, draft.extraId)).problems).toEqual(["Photo 1 has been changed", "Photo 2 is missing"]);
});

it.each([
  ["update extra_versions set content_json = replace(content_json, 'Move the drain', 'Move the bath') where id = ?", "The work, price and days have been changed"],
  ["update extra_versions set total_minor = total_minor + 1 where id = ?", "The work, price and days have been changed"],
  ["update decisions set signature_json = replace(signature_json, '300', '301') where version_id = ?", "The signature has been changed"],
  ["update decisions set signature_json = null where version_id = ?", "The signature has been changed"],
  ["update decisions set signer_name = 'Somebody else' where version_id = ?", "The name, answer and times don't match the fingerprint"],
  ["update decisions set device_at = '2027-01-04T10:00:00.000Z' where version_id = ?", "The name, answer and times don't match the fingerprint"],
])("%s", async (statement, problem) => {
  const owner = await makeAccount();
  const { draft } = await signedExtra(owner);
  tamper(statement, draft.versionId);
  const result = await check(owner, draft.extraId);
  expect(result.ok).toBe(false);
  expect(result.problems).toContain(problem);
});

it("history: a changed entry, a lost last entry and a lost answer all show", async () => {
  const owner = await makeAccount();
  const a = await signedExtra(owner);
  tamper("update extra_events set payload_json = '{}' where extra_id = ? and type = 'approved'", a.draft.extraId);
  await expect(check(owner, a.draft.extraId)).resolves.toMatchObject({ ok: false });

  const b = await signedExtra(owner);
  tamper("delete from extra_events where extra_id = ? and type = 'approved'", b.draft.extraId);
  expect((await check(owner, b.draft.extraId)).problems).toContain("The history has been changed");

  const c = await signedExtra(owner);
  tamper("delete from decisions where version_id = ?", c.draft.versionId);
  expect((await check(owner, c.draft.extraId)).problems).toContain("The history has been changed");
});

it("another business can't check or open a record", async () => {
  const [owner, other] = [await makeAccount(), await makeAccount("Somebody else")];
  const { draft, jobId } = await signedExtra(owner);
  expect((await checkRoute(req(`/api/extras/${draft.extraId}/check`, { cookie: other.cookie }), ctx({ id: draft.extraId }))).status).toBe(404);
  expect((await checkRoute(req(`/api/extras/${draft.extraId}/check`), ctx({ id: draft.extraId }))).status).toBe(401);
  expect(() => recordPage(businessIdOf(other), draft.extraId)).toThrow();
  expect(() => jobSummary(businessIdOf(other), jobId)).toThrow();
});

it("a record is an answered version only, and says when a newer one took its place", async () => {
  const owner = await makeAccount();
  const business = businessIdOf(owner);
  const { draft } = await signedExtra(owner);
  expect(recordPage(business, draft.extraId)).toMatchObject({ photoIds: draft.content.photoIds, replacedBy: null, record: { versionNumber: 1, totalMinor: 12_000 } });
  expect(() => recordPage(business, draft.extraId, 2)).toThrow();

  const next = { ...draft, versionId: newId(), rev: 1, content: { ...draft.content, addedDays: 3 } };
  await ok(await sync(owner, next));
  expect(() => recordPage(business, draft.extraId, 2)).toThrow();
  await ok(await sync(owner, decideBody(next)));
  expect(recordPage(business, draft.extraId)).toMatchObject({ record: { versionNumber: 2, addedDays: 3 }, replacedBy: null });
  expect(recordPage(business, draft.extraId, 1)).toMatchObject({ record: { versionNumber: 1, addedDays: 1 }, replacedBy: 2 });
  expect(await check(owner, draft.extraId)).toEqual({ ok: true, problems: [] });
});

it("the summary keeps signed and unsigned apart and leaves plain drafts out", async () => {
  const owner = await makeAccount();
  const { jobId, draft } = await signedExtra(owner);
  const declined = draftBody(jobId);
  await ok(await sync(owner, declined));
  await ok(await sync(owner, decideBody(declined, { decision: "declined", declineReason: "Too much", signature: null }, { jobTotalMinor: 1_224_000 })));
  await ok(await sync(owner, draftBody(jobId)));

  const { extras, drafts, totals } = jobSummary(businessIdOf(owner), jobId);
  expect(drafts).toBe(1);
  expect(extras.map(({ number, signed, open }) => [number, signed?.totalMinor ?? null, open?.status ?? null])).toEqual([
    [1, 12_000, null],
    [2, null, "declined"],
  ]);
  expect(totals.newTotalMinor).toBe(1_212_000);

  // A change nobody has been shown stays out of it. The signed price still stands.
  await ok(await sync(owner, { ...draft, versionId: newId(), rev: 1, content: { ...draft.content, addedDays: 9 } }));
  expect(jobSummary(businessIdOf(owner), jobId).extras[0]).toMatchObject({ signed: { totalMinor: 12_000, addedDays: 1, answer: { by: "Anna Kowalska" } }, open: null });
});
