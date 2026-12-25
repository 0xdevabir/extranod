import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { POST as decideRoute } from "@/app/a/[token]/decide/route";
import { POST as riskRoute } from "@/app/api/extras/[id]/risk/route";
import { POST as linkRoute } from "@/app/api/versions/[id]/link/route";
import { gateFor } from "@/lib/gate";
import { newId } from "@/lib/id";
import { getDb } from "@/server/db";
import { chainHolds, eventsOf } from "@/server/events";
import { extraPage } from "@/server/extra-page";
import { versionsOf } from "@/server/extras";
import { clientPage, openLink } from "@/server/links";
import { rateLimits } from "@/server/schema";
import { addPhoto, boot, businessIdOf, ctx, decideBody, draftBody, makeAccount, makeJob, req, scribble, sync, type Account } from "./helpers";

let owner: Account;
beforeAll(async () => {
  owner = await makeAccount();
});
beforeEach(() => {
  getDb().delete(rateLimits).run();
});

type Draft = ReturnType<typeof draftBody>;
const json = async (response: Response) => (await response.json()) as Record<string, unknown> & { error?: { code: string; message: string } };
const extraOf = async (id: string) => (await boot(owner)).extras.find((e) => e.id === id)!;
const statuses = (id: string) => versionsOf(getDb(), id).map((v) => v.status);
const plate = async (id: string) => {
  const { latest, approved, ownRisk } = await extraOf(id);
  return gateFor({ latest, approved, ownRisk, clientName: "Anna" });
};
const risk = (id: string, decidedBy: unknown = "Marek", account = owner) =>
  riskRoute(req(`/api/extras/${id}/risk`, { cookie: account.cookie, body: { decidedBy } }), ctx({ id }));

async function send(draft: Draft): Promise<string> {
  expect((await sync(owner, draft)).status).toBe(200);
  const made = await linkRoute(req(`/api/versions/${draft.versionId}/link`, { cookie: owner.cookie, body: { rev: draft.rev } }), ctx({ id: draft.versionId }));
  const { url, error } = await json(made);
  if (error) throw new Error(error.message);
  return String(url).split("/a/")[1]!;
}
function open(token: string) {
  const opened = openLink(token);
  if (opened.state !== "live") throw new Error(opened.state);
  return clientPage(opened);
}
async function answer(token: string, decision: "approved" | "declined" = "approved") {
  const { contentHash, totalWithMinor } = open(token);
  const approved = decision === "approved";
  const body = {
    contentHash, shownJobTotalMinor: totalWithMinor, decision, declineReason: approved ? null : "Too much", signerName: "Anna Kowalska",
    signature: approved ? scribble : null, deviceAt: "2027-01-05T10:00:00.000Z",
  };
  const response = await decideRoute(req(`/a/${token}/decide`, { body }), ctx({ token }));
  expect(response.status).toBe(200);
}
/** The next version, as a phone makes it from the last one. */
const change = (draft: Draft, unitMinor: number, addedDays = draft.content.addedDays): Draft => ({
  ...draft,
  versionId: newId(),
  rev: draft.rev + 1,
  content: { ...draft.content, addedDays, lines: [{ ...draft.content.lines[0]!, unitMinor }] },
});

describe("changing an extra the client has seen", () => {
  it("turns off the old link, keeps the photos and shows the client what changed", async () => {
    const jobId = await makeJob(owner);
    const first = draftBody(jobId);
    await sync(owner, first);
    const photo = await addPhoto(owner, first.extraId);
    const withPhoto = { ...first, rev: 2, content: { ...first.content, photoIds: [photo] } };
    const one = await send(withPhoto);
    await answer(one);
    const second = change(withPhoto, 12_500, 3);
    const two = await send(second);
    // The answered link is the client's own copy, so it stays.
    expect(open(one).decision).toMatchObject({ decision: "approved" });
    const { record, jobTotalMinor, totalWithMinor } = open(two);
    expect(record).toMatchObject({ versionNumber: 2, totalMinor: 15_000, replaces: { number: 1, totalMinor: 12_000, addedDays: 1 } });
    expect([jobTotalMinor, totalWithMinor]).toEqual([1_212_000, 1_215_000]);

    const third = change(second, 13_000);
    expect((await sync(owner, third)).status).toBe(200);
    expect(openLink(two).state).toBe("off");
    expect(statuses(first.extraId)).toEqual(["approved", "superseded", "draft"]);
    expect(await plate(first.extraId)).toMatchObject({ word: "GO", phrase: "for version 1 only" });
    // The page still shows what the client last saw while the change is being written.
    expect(extraPage(businessIdOf(owner), first.extraId)).toMatchObject({ latest: { number: 3 }, seen: { number: 2 }, link: null, photoIds: [photo] });
  });

  it("leaves version 1 in force when version 2 is declined, and the same price can be asked again", async () => {
    const draft = draftBody(await makeJob(owner));
    await answer(await send(draft));
    const second = change(draft, 20_000);
    await answer(await send(second), "declined");
    expect(await extraOf(draft.extraId)).toMatchObject({ approved: { number: 1, totalMinor: 12_000 }, latest: { number: 2, status: "declined" } });
    expect(await plate(draft.extraId)).toMatchObject({ state: "go", phrase: "for version 1 only", detail: expect.stringContaining("Anna said no") });
    await answer(await send(change(second, 20_000)));
    expect(await extraOf(draft.extraId)).toMatchObject({ approved: { number: 3, totalMinor: 24_000 } });
    expect(await plate(draft.extraId)).toMatchObject({ state: "go", phrase: "approved" });
  });

  it("names the version the client answered, not the change waiting on top of it", async () => {
    const draft = draftBody(await makeJob(owner));
    const link = await send(draft);
    expect((await extraOf(draft.extraId)).answered).toBeNull();
    await answer(link);
    const second = change(draft, 20_000);
    second.content.description = "Move the drain and the sink";
    const secondLink = await send(second);
    expect(await extraOf(draft.extraId)).toMatchObject({
      unseenAnswer: true, latest: { number: 2, title: "Move the drain and the sink" }, answered: { number: 1, title: "Move the drain", decision: "approved" },
    });
    await answer(secondLink, "declined");
    await sync(owner, change(second, 15_000));
    expect(await extraOf(draft.extraId)).toMatchObject({ latest: { number: 3 }, answered: { number: 2, title: "Move the drain and the sink", decision: "declined" } });
  });

  it("says so when two phones change the same draft, instead of dropping one quietly", async () => {
    const draft = draftBody(await makeJob(owner));
    await sync(owner, draft);
    expect((await sync(owner, draft)).status).toBe(200);
    const other = { ...draft, content: { ...draft.content, addedDays: 9 } };
    const refused = await sync(owner, other);
    expect([refused.status, (await json(refused)).error?.code]).toEqual([409, "changed"]);
    expect((await sync(owner, { ...other, rev: 2 })).status).toBe(200);
  });
});

describe("cancelling by link", () => {
  it("takes the extra off the job only once the client signs", async () => {
    const draft = draftBody(await makeJob(owner));
    await answer(await send(draft));
    const cancel = { ...draft, versionId: newId(), rev: 2, cancels: true, content: { ...draft.content, description: "Cancelled: Move the drain", lines: [], addedDays: 0 } };
    const token = await send(cancel);
    const waiting = await extraOf(draft.extraId);
    expect(waiting.approved?.totalMinor).toBe(12_000);
    // A change begun now starts from what was signed, not from the empty cancellation.
    expect(waiting.approvedContent?.lines).toHaveLength(1);
    expect(open(token)).toMatchObject({ jobTotalMinor: 1_212_000, totalWithMinor: 1_200_000 });
    await answer(token);
    expect(await plate(draft.extraId)).toMatchObject({ state: "stop", phrase: "cancelled" });
    expect((await extraOf(draft.extraId)).approved?.totalMinor).toBe(0);
  });
});

describe("starting without approval", () => {
  it("records who decided, stays red, and only a signature turns it green", async () => {
    const draft = draftBody(await makeJob(owner));
    await sync(owner, draft);
    expect((await risk(draft.extraId, " Marek Nowak ")).status).toBe(200);
    expect((await extraOf(draft.extraId)).ownRisk).toMatchObject({ decidedBy: "Marek Nowak", startedAt: expect.any(String) });
    expect(await plate(draft.extraId)).toMatchObject({ state: "risk", word: "STARTED AT OWN RISK", phrase: "not approved" });
    expect((await json(await risk(draft.extraId, "Someone else"))).error?.message).toContain("Marek Nowak");
    // The work has begun, so the extra can't quietly vanish.
    expect((await sync(owner, { type: "discard_draft", extraId: draft.extraId })).status).toBe(409);

    await answer(await send({ ...draft, rev: 2 }), "declined");
    expect((await plate(draft.extraId)).state).toBe("risk");
    await answer(await send(change({ ...draft, rev: 2 }, 9_000)));
    expect((await plate(draft.extraId)).state).toBe("go");
    const history = eventsOf(getDb(), draft.extraId);
    expect(chainHolds(history)).toBe(true);
    expect(history.map((e) => e.type)).toContain("risk");
    expect(extraPage(businessIdOf(owner), draft.extraId).history.map((line) => line.text)).toContain("Marek Nowak decided to start without approval");
  });

  it("needs a name, an unsigned extra, and its owner", async () => {
    const draft = draftBody(await makeJob(owner));
    await sync(owner, draft);
    expect((await risk(draft.extraId, " ")).status).toBe(422);
    const other = await makeAccount("Other Ltd");
    expect((await risk(draft.extraId, "Marek", other)).status).toBe(404);
    expect((await sync(owner, decideBody(draft))).status).toBe(200);
    expect((await json(await risk(draft.extraId))).error?.code).toBe("approved");
  });
});
