import fs from "node:fs";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import { GET as bootRoute } from "@/app/api/bootstrap/route";
import { PUT as putPhoto } from "@/app/api/photos/[id]/route";
import { POST as syncRoute } from "@/app/api/sync/route";
import { newId } from "@/lib/id";
import type { Bootstrap } from "@/server/bootstrap";
import { photoPath } from "@/server/photos";
import { businessIdOf, ctx, draftBody, makeAccount, makeJob, req, type Account } from "./helpers";

let owner: Account, other: Account, jobId: string;
beforeAll(async () => {
  owner = await makeAccount();
  other = await makeAccount("Other Ltd");
  jobId = await makeJob(owner);
});
const sync = (account: Account, body: unknown) => syncRoute(req("/api/sync", { cookie: account.cookie, body }), ctx());
const boot = async (account: Account) => (await (await bootRoute(req("/api/bootstrap", { cookie: account.cookie }), ctx())).json()) as Bootstrap;
const extraOf = async (id: string) => (await boot(owner)).extras.find((e) => e.id === id);

describe("saving a draft", () => {
  it("creates the extra once, however often it is sent", async () => {
    const body = draftBody(jobId);
    const answers = await Promise.all([sync(owner, body), sync(owner, body), sync(owner, body)]);
    for (const answer of answers) expect(await answer.json()).toEqual({ number: 1, versionId: body.versionId });
    expect((await boot(owner)).extras.filter((e) => e.id === body.extraId)).toHaveLength(1);
    expect((await (await sync(owner, draftBody(jobId))).json()) as object).toMatchObject({ number: 2 });
  });

  it("works out the price itself and ignores an older copy that arrives late", async () => {
    const body = draftBody(jobId);
    const line = body.content.lines[0]!;
    await sync(owner, { ...body, rev: 5, content: { ...body.content, lines: [{ ...line, unitMinor: 20_000 }] } });
    await sync(owner, { ...body, rev: 4 });
    expect((await extraOf(body.extraId))!.latest).toMatchObject({ totalMinor: 24_000, content: { lines: [{ unitMinor: 20_000 }] } });
  });

  it("moves to another job with a new number there", async () => {
    const second = await makeJob(owner);
    const body = draftBody(jobId);
    await sync(owner, body);
    expect(await (await sync(owner, { ...body, jobId: second, rev: 2 })).json()).toMatchObject({ number: 1 });
    expect(await extraOf(body.extraId)).toMatchObject({ jobId: second, number: 1 });
  });

  it("hides other people's jobs, extras and versions", async () => {
    const mine = draftBody(jobId);
    await sync(owner, mine);
    const theirJob = await makeJob(other);
    expect((await sync(other, draftBody(jobId))).status).toBe(404);
    expect((await sync(other, { ...mine, jobId: theirJob, rev: 9 })).status).toBe(404);
    expect((await sync(other, { ...draftBody(theirJob), versionId: mine.versionId })).status).toBe(404);
    expect((await boot(other)).extras).toHaveLength(0);
  });

  it("refuses nonsense and needs a session", async () => {
    const body = draftBody(jobId);
    expect((await sync(owner, { ...body, rev: 0 })).status).toBe(422);
    expect((await sync(owner, { ...body, content: { ...body.content, addedDays: 1e6 } })).status).toBe(422);
    expect((await sync(owner, { ...body, extraId: "../../etc" })).status).toBe(422);
    expect((await syncRoute(req("/api/sync", { body }), ctx())).status).toBe(401);
  });
});

describe("deleting a draft", () => {
  it("removes it with its photos, gives the last number back, and can be repeated", async () => {
    const job = await makeJob(owner);
    const photoId = newId();
    const body = draftBody(job, { photoIds: [photoId] });
    await sync(owner, body);
    const raw = new Uint8Array(await sharp({ create: { width: 40, height: 30, channels: 3, background: "#888" } }).jpeg().toBuffer());
    const put = await putPhoto(req(`/api/photos/${photoId}?extraId=${body.extraId}`, { method: "PUT", cookie: owner.cookie, raw }), ctx({ id: photoId }));
    expect(put.ok).toBe(true);
    const file = photoPath(businessIdOf(owner), photoId);
    expect(fs.existsSync(file)).toBe(true);

    const gone = { type: "discard_draft", extraId: body.extraId };
    await sync(other, gone);
    expect(await extraOf(body.extraId)).toBeDefined();
    expect((await sync(owner, gone)).ok).toBe(true);
    expect((await sync(owner, gone)).ok).toBe(true);
    expect(await extraOf(body.extraId)).toBeUndefined();
    expect(fs.existsSync(file)).toBe(false);
    expect(await (await sync(owner, draftBody(job))).json()).toMatchObject({ number: 1 });
  });
});
