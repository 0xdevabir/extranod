import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { POST as decideRoute } from "@/app/a/[token]/decide/route";
import { GET as photoRoute } from "@/app/a/[token]/photos/[n]/route";
import { POST as questionRoute } from "@/app/a/[token]/question/route";
import { POST as seenRoute } from "@/app/a/[token]/seen/route";
import { POST as openedRoute } from "@/app/api/extras/[id]/opened/route";
import { DELETE as offRoute } from "@/app/api/links/[id]/route";
import { POST as answerRoute } from "@/app/api/questions/[id]/answer/route";
import { POST as linkRoute } from "@/app/api/versions/[id]/link/route";
import { newId } from "@/lib/id";
import { getDb } from "@/server/db";
import { chainHolds, eventsOf } from "@/server/events";
import { clientPage, openLink } from "@/server/links";
import { decisionOf } from "@/server/records";
import { approvalLinks, rateLimits } from "@/server/schema";
import { addPhoto, boot, ctx, decideBody, draftBody, makeAccount, makeJob, req, scribble, sync, type Account } from "./helpers";

let owner: Account;
beforeAll(async () => {
  owner = await makeAccount();
});
beforeEach(() => {
  getDb().delete(rateLimits).run();
});

const json = async (response: Response) => (await response.json()) as Record<string, unknown> & { error?: { code: string; message: string } };
const extraOf = async (id: string) => (await boot(owner)).extras.find((e) => e.id === id)!;
const link = (versionId: string, rev = 1, account = owner) =>
  linkRoute(req(`/api/versions/${versionId}/link`, { cookie: account.cookie, body: { rev } }), ctx({ id: versionId }));
const tokenOf = (url: unknown) => String(url).split("/a/")[1]!;
const page = (token: string) => {
  const opened = openLink(token);
  if (opened.state !== "live") throw new Error(opened.state);
  return clientPage(opened);
};
const events = (extraId: string) => eventsOf(getDb(), extraId).map((e) => e.type);
const linkRow = (id: string) => getDb().select().from(approvalLinks).where(eq(approvalLinks.id, id)).get()!;

async function sent(over: Record<string, unknown> = {}, jobId?: string) {
  const draft = draftBody(jobId ?? (await makeJob(owner)), over);
  expect((await sync(owner, draft)).status).toBe(200);
  const made = await json(await link(draft.versionId));
  return { draft, id: String(made.id), url: String(made.url), token: tokenOf(made.url) };
}

const answer = (token: string, over: Record<string, unknown> = {}, cookie?: string) => {
  const { contentHash, totalWithMinor } = page(token);
  const body = {
    contentHash, shownJobTotalMinor: totalWithMinor, decision: "approved", declineReason: null,
    signerName: "Anna Kowalska", signature: scribble, deviceAt: "2027-01-05T10:00:00.000Z", ...over,
  };
  return decideRoute(req(`/a/${token}/decide`, { body, cookie }), ctx({ token }));
};
const decline = { decision: "declined", declineReason: "Too much this month", signature: null };
const seen = (token: string, cookie?: string) => seenRoute(req(`/a/${token}/seen`, { method: "POST", cookie }), ctx({ token }));
const ask = (token: string, body: string, id = newId(), cookie?: string) =>
  questionRoute(req(`/a/${token}/question`, { body: { id, body }, cookie }), ctx({ token }));

describe("making a link", () => {
  it("locks the version, keeps no copy of the link, and gives the same one again", async () => {
    const { draft, token, url, id } = await sent();
    expect(token).toMatch(/^[\w-]{43}$/);
    expect(JSON.stringify(linkRow(id))).not.toContain(token);
    expect((await json(await link(draft.versionId))).url).toBe(url);
    const extra = await extraOf(draft.extraId);
    expect(extra.latest.status).toBe("sent");
    expect(extra.link).toMatchObject({ seenAt: null, off: false });
    expect(JSON.stringify(await boot(owner))).not.toContain(token);
    expect(events(draft.extraId)).toEqual(["locked", "sent"]);
  });

  it("refuses unfinished work, an old copy, and other people's extras", async () => {
    const job = await makeJob(owner);
    const empty = draftBody(job, { description: "", lines: [] });
    await sync(owner, empty);
    expect((await link(empty.versionId)).status).toBe(422);
    const draft = draftBody(job);
    await sync(owner, { ...draft, rev: 5 });
    expect((await link(draft.versionId, 4)).status).toBe(409);
    expect((await link(draft.versionId, 5, await makeAccount("Someone else"))).status).toBe(404);
    expect((await extraOf(draft.extraId)).latest.status).toBe("draft");
  });

  it("shows the client nothing about cost or markup", async () => {
    const { token } = await sent({
      lines: [{ id: "a", description: "Tiles", unit: "each", qtyMilli: 1000, unitMinor: 10_000, markupMilliPct: 15_000, taxable: true }],
    });
    expect(JSON.stringify(page(token))).not.toMatch(/markup|unitMinor|internal/i);
  });
});

describe("opening a link", () => {
  it("leaves no trace when it is only fetched, and counts once it has been looked at", async () => {
    const { draft, token, id } = await sent();
    const before = JSON.stringify([linkRow(id), await extraOf(draft.extraId), events(draft.extraId)]);
    openLink(token);
    page(token);
    expect(JSON.stringify([linkRow(id), await extraOf(draft.extraId), events(draft.extraId)])).toBe(before);

    await seen(token, owner.cookie);
    expect(linkRow(id).firstSeenAt).toBeNull();
    await seen(token);
    const first = linkRow(id).firstSeenAt;
    expect(first).not.toBeNull();
    await seen(token);
    expect(linkRow(id).firstSeenAt).toBe(first);
    expect(events(draft.extraId).filter((e) => e === "seen")).toHaveLength(1);
  });

  it("treats a guessed link as missing", async () => {
    const { token } = await sent();
    for (const guess of ["x", "a".repeat(43), token.slice(0, 42) + (token.endsWith("A") ? "B" : "A"), `${token}A`]) {
      expect(openLink(guess).state).toBe("unknown");
      expect((await seen(guess)).status).toBe(404);
      expect((await photoRoute(req(`/a/${guess}/photos/1`), ctx({ token: guess, n: "1" }))).status).toBe(404);
    }
  });

  it("says only who to ask once it has expired or been turned off", async () => {
    const expired = await sent();
    getDb().update(approvalLinks).set({ expiresAt: "2020-01-01T00:00:00.000Z" }).where(eq(approvalLinks.id, expired.id)).run();
    const off = await sent();
    const other = await makeAccount("Someone else");
    const turnOff = (account: Account) => offRoute(req(`/api/links/${off.id}`, { method: "DELETE", cookie: account.cookie }), ctx({ id: off.id }));
    expect((await turnOff(other)).status).toBe(404);
    expect((await turnOff(owner)).status).toBe(200);
    expect((await turnOff(owner)).status).toBe(200);
    for (const { token, draft } of [expired, off]) {
      expect(openLink(token)).toEqual({ state: "off", businessName: "Harbour Tiling" });
      const body = { contentHash: "0".repeat(64), shownJobTotalMinor: 1, ...decline, signerName: "Anna", deviceAt: "2027-01-05T10:00:00.000Z" };
      const late = await decideRoute(req(`/a/${token}/decide`, { body }), ctx({ token }));
      expect(late.status).toBe(410);
      expect((await json(late)).error!.message).toContain("Harbour Tiling");
      expect((await ask(token, "Still there?")).status).toBe(410);
      expect(decisionOf(getDb(), draft.versionId)).toBeUndefined();
      const again = tokenOf((await json(await link(draft.versionId))).url);
      expect(again).not.toBe(token);
      expect(openLink(again).state).toBe("live");
    }
  });

  it("serves this version's photos and no others", async () => {
    const draft = draftBody(await makeJob(owner));
    await sync(owner, draft);
    const photoIds = [await addPhoto(owner, draft.extraId)];
    await addPhoto(owner, draft.extraId, "#123");
    await sync(owner, { ...draft, rev: 2, content: { ...draft.content, photoIds } });
    const token = tokenOf((await json(await link(draft.versionId, 2))).url);
    const photo = (n: string) => photoRoute(req(`/a/${token}/photos/${n}`), ctx({ token, n }));
    const first = await photo("1");
    expect([first.status, first.headers.get("content-type")]).toEqual([200, "image/jpeg"]);
    for (const n of ["0", "2", "x", "1.0"]) expect((await photo(n)).status).toBe(404);
  });
});

describe("answering by link", () => {
  it("approves once, moves the job total and becomes the client's copy", async () => {
    const { draft, token, id } = await sent();
    expect(page(token)).toMatchObject({ jobTotalMinor: 1_200_000, totalWithMinor: 1_212_000, decision: null });
    const response = await answer(token);
    expect(await json(response)).toEqual({ outcome: "saved", decision: "approved" });
    expect(await json(await answer(token, { shownJobTotalMinor: 1_212_000 }))).toEqual({ outcome: "saved", decision: "approved" });
    expect(await json(await answer(token, { ...decline, deviceAt: "2027-01-05T11:00:00.000Z" }))).toEqual({ outcome: "already_answered", decision: "approved" });

    expect(decisionOf(getDb(), draft.versionId)).toMatchObject({ method: "link", shownJobTotalMinor: 1_212_000, signerName: "Anna Kowalska" });
    expect(chainHolds(eventsOf(getDb(), draft.extraId))).toBe(true);
    expect(page(token).jobTotalMinor).toBe(1_212_000);
    const days = (Date.parse(linkRow(id).viewUntil!) - Date.now()) / 86_400_000;
    expect(Math.round(days)).toBe(90);
    expect((await ask(token, "One more thing?")).status).toBe(409);

    expect(await extraOf(draft.extraId)).toMatchObject({ unseenAnswer: true, approved: { number: 1 } });
    await openedRoute(req(`/api/extras/${draft.extraId}/opened`, { method: "POST", cookie: owner.cookie }), ctx({ id: draft.extraId }));
    expect((await extraOf(draft.extraId)).unseenAnswer).toBe(false);
  });

  it("needs a reason to decline and a signature to approve", async () => {
    const { draft, token } = await sent();
    expect((await answer(token, { ...decline, declineReason: null })).status).toBe(422);
    expect((await answer(token, { ...decline, declineReason: "no" })).status).toBe(422);
    expect((await answer(token, { signature: null })).status).toBe(422);
    expect((await answer(token, decline)).status).toBe(200);
    expect(decisionOf(getDb(), draft.versionId)).toMatchObject({ decision: "declined", declineReason: "Too much this month" });
    expect(page(token).jobTotalMinor).toBe(1_200_000);
  });

  it("asks again if the page or the job total is out of date", async () => {
    const jobId = await makeJob(owner);
    const a = await sent({}, jobId);
    const b = await sent({}, jobId);
    const old = page(b.token).totalWithMinor;
    expect((await answer(a.token)).status).toBe(200);
    const late = await answer(b.token, { shownJobTotalMinor: old });
    expect([late.status, (await json(late)).error!.code]).toEqual([409, "job_total"]);
    expect((await answer(b.token, { contentHash: "0".repeat(64) })).status).toBe(409);
    expect((await answer(b.token)).status).toBe(200);
    expect(page(b.token).jobTotalMinor).toBe(1_224_000);
  });

  it("keeps one answer when two arrive together", async () => {
    const { draft, token } = await sent();
    const results = await Promise.all([
      answer(token).then(json),
      answer(token, { ...decline, deviceAt: "2027-01-05T10:00:01.000Z" }).then(json),
      answer(token, { deviceAt: "2027-01-05T10:00:02.000Z", signerName: "Piotr" }).then(json),
    ]);
    expect(results.filter((r) => r.outcome === "saved")).toHaveLength(1);
    expect(new Set(results.map((r) => r.decision)).size).toBe(1);
    expect(events(draft.extraId).filter((e) => e === "approved" || e === "declined")).toHaveLength(1);
  });

  it("never lets the contractor answer their own link", async () => {
    const { draft, token } = await sent();
    expect((await answer(token, {}, owner.cookie)).status).toBe(403);
    expect((await ask(token, "Is this fine?", newId(), owner.cookie)).status).toBe(403);
    expect(decisionOf(getDb(), draft.versionId)).toBeUndefined();
  });

  it("works with a signature given on the contractor's phone, whichever comes first", async () => {
    const { draft, token } = await sent();
    expect(await json(await sync(owner, decideBody(draft)))).toMatchObject({ outcome: "saved", versionId: draft.versionId });
    expect(page(token).decision).toMatchObject({ method: "contractor_phone" });
    expect(await json(await answer(token, decline))).toEqual({ outcome: "already_answered", decision: "approved" });
  });

  it("stops working when a newer version is started, unless it was already answered", async () => {
    const open = await sent();
    await sync(owner, { ...open.draft, versionId: newId(), rev: 2 });
    expect(openLink(open.token).state).toBe("off");
    expect((await link(open.draft.versionId, 2)).status).toBe(409);

    const done = await sent();
    await answer(done.token);
    const next = { ...done.draft, versionId: newId(), rev: 2 };
    await sync(owner, next);
    expect(openLink(done.token).state).toBe("live");
    const second = tokenOf((await json(await link(next.versionId, 2))).url);
    // The same price again: signing it changes nothing on the job total.
    expect(page(second).totalWithMinor).toBe(1_212_000);
    expect((await answer(second)).status).toBe(200);
    expect(page(second).jobTotalMinor).toBe(1_212_000);
    expect(page(done.token).replacedBy).toBe(2);
  });

  it("limits how fast one link can be tried", async () => {
    const { token } = await sent();
    const codes: number[] = [];
    for (let i = 0; i < 12; i++) codes.push((await answer(token, { contentHash: "0".repeat(64) })).status);
    expect(codes.slice(0, 10)).toEqual(Array(10).fill(409));
    expect(codes.slice(10)).toEqual([429, 429]);
  });
});

describe("questions", () => {
  it("are answered once, on the same page", async () => {
    const { draft, token } = await sent();
    const id = newId();
    expect((await ask(token, "  Which drain?  ", id)).status).toBe(200);
    expect((await ask(token, "Which drain?", id)).status).toBe(200);
    expect(page(token).questions.map((q) => [q.body, q.answer])).toEqual([["Which drain?", null]]);
    expect((await extraOf(draft.extraId)).openQuestions).toBe(1);

    const reply = (account: Account, text: string) =>
      answerRoute(req(`/api/questions/${id}/answer`, { cookie: account.cookie, body: { answer: text } }), ctx({ id }));
    expect((await reply(await makeAccount("Someone else"), "Hi")).status).toBe(404);
    expect((await reply(owner, "The one by the wall.")).status).toBe(200);
    expect((await reply(owner, "The one by the wall.")).status).toBe(200);
    expect((await reply(owner, "Another.")).status).toBe(409);
    expect(page(token).questions[0]!.answer).toBe("The one by the wall.");
    expect((await extraOf(draft.extraId)).openQuestions).toBe(0);
  });

  it("stop at twenty for one link and can't be reached from another", async () => {
    const { token } = await sent();
    const other = await sent();
    const first = newId();
    for (let i = 0; i < 20; i++) {
      getDb().delete(rateLimits).run();
      expect((await ask(token, `Question ${i}`, i ? newId() : first)).status).toBe(200);
    }
    getDb().delete(rateLimits).run();
    expect((await ask(token, "One more")).status).toBe(409);
    expect((await ask(other.token, "Copy", first)).status).toBe(404);
  });
});
