import { beforeEach, expect, it } from "vitest";
import { POST as decideRoute } from "@/app/a/[token]/decide/route";
import { POST as billedRoute } from "@/app/api/extras/[id]/billed/route";
import { POST as riskRoute } from "@/app/api/extras/[id]/risk/route";
import { POST as linkRoute } from "@/app/api/versions/[id]/link/route";
import { billingNote } from "@/lib/ledger";
import { newId } from "@/lib/id";
import { getDb } from "@/server/db";
import { chainHolds, eventsOf } from "@/server/events";
import { extraPage } from "@/server/extra-page";
import { jobPage } from "@/server/job-page";
import { clientPage, openLink } from "@/server/links";
import { rateLimits } from "@/server/schema";
import { businessIdOf, ctx, draftBody, makeAccount, makeJob, req, scribble, sync, type Account } from "./helpers";

beforeEach(() => {
  getDb().delete(rateLimits).run();
});

type Draft = ReturnType<typeof draftBody>;
type Priced = { qty?: number; unit: number; markup?: number };
const linesOf = (lines: Priced[]) =>
  lines.map(({ qty = 1000, unit, markup = 0 }, i) => ({ id: `l${i}`, description: `Line ${i + 1}`, unit: "", qtyMilli: qty, unitMinor: unit as number | null, markupMilliPct: markup, taxable: true }));
const EXAMPLE_A = [{ qty: 1500, unit: 4_500 }, { qty: 2000, unit: 1_235, markup: 15_000 }];

function phone(owner: Account, jobId: string) {
  const ok = async (response: Response) => {
    const body = (await response.json()) as { url?: string; error?: { message: string } };
    if (!response.ok) throw new Error(body.error?.message);
    return body;
  };
  return {
    draft: (lines: Priced[], addedDays = 0): Draft => draftBody(jobId, { lines: linesOf(lines), addedDays }),
    next: (draft: Draft, lines: Priced[], addedDays: number): Draft => ({ ...draft, versionId: newId(), rev: draft.rev + 1, content: { ...draft.content, lines: linesOf(lines), addedDays } }),
    save: async (draft: Draft) => void (await ok(await sync(owner, draft))),
    async send(draft: Draft): Promise<string> {
      await ok(await sync(owner, draft));
      const body = await ok(await linkRoute(req(`/api/versions/${draft.versionId}/link`, { cookie: owner.cookie, body: { rev: draft.rev } }), ctx({ id: draft.versionId })));
      return body.url!.split("/a/")[1]!;
    },
    async answer(token: string, decision: "approved" | "declined" = "approved") {
      const opened = openLink(token);
      if (opened.state !== "live") throw new Error(opened.state);
      const { contentHash, totalWithMinor } = clientPage(opened);
      const signature = decision === "approved" ? scribble : null;
      const body = { contentHash, shownJobTotalMinor: totalWithMinor, decision, declineReason: decision === "declined" ? "Too much" : null, signerName: "Anna Kowalska", signature, deviceAt: "2027-01-05T10:00:00.000Z" };
      await ok(await decideRoute(req(`/a/${token}/decide`, { body }), ctx({ token })));
    },
    risk: async (draft: Draft) =>
      void (await ok(await riskRoute(req(`/api/extras/${draft.extraId}/risk`, { cookie: owner.cookie, body: { decidedBy: "Marek" } }), ctx({ id: draft.extraId })))),
    bill: (draft: Draft, body: object, account = owner) => billedRoute(req(`/api/extras/${draft.extraId}/billed`, { cookie: account.cookie, body }), ctx({ id: draft.extraId })),
  };
}

function ledger(owner: Account, jobId: string) {
  const { newTotalMinor, waitingMinor, atRiskMinor, billedMinor, unbilledMinor, newFinish } = jobPage(businessIdOf(owner), jobId).totals;
  return [newTotalMinor, waitingMinor, atRiskMinor, billedMinor, unbilledMinor, newFinish];
}

it("the ten steps of the worked example, through the same routes the phones use", async () => {
  const owner = await makeAccount();
  const jobId = await makeJob(owner);
  const { draft, next, save, send, answer, risk, bill } = phone(owner, jobId);
  const now = () => ledger(owner, jobId);
  expect(now()).toEqual([1_200_000, 0, 0, 0, 0, "2027-03-10"]);

  const one = draft(EXAMPLE_A, 1);
  const oneLink = await send(one);
  expect(now()).toEqual([1_200_000, 11_509, 0, 0, 0, "2027-03-10"]);
  await answer(oneLink);
  expect(now()).toEqual([1_211_509, 0, 0, 0, 11_509, "2027-03-11"]);
  expect((await bill(one, { billed: true, totalMinor: 11_509 })).status).toBe(200);
  const step4 = [1_211_509, 0, 0, 11_509, 0, "2027-03-11"];
  expect(now()).toEqual(step4);

  const two = next(one, [{ unit: 12_500 }], 2);
  const twoLink = await send(two);
  expect(now()).toEqual([1_211_509, 3_491, 0, 11_509, 0, "2027-03-11"]);
  await answer(twoLink, "declined");
  expect(now()).toEqual(step4);
  const again = next(two, [{ unit: 12_500 }], 2);
  const againLink = await send(again);
  expect(now()).toEqual([1_211_509, 3_491, 0, 11_509, 0, "2027-03-11"]);
  await answer(againLink);
  expect(now()).toEqual([1_215_000, 0, 0, 11_509, 3_491, "2027-03-12"]);

  await answer(await send(draft([{ unit: 20_000 }])), "declined");
  expect(now()).toEqual([1_215_000, 0, 0, 11_509, 3_491, "2027-03-12"]);
  await answer(await send(draft([{ unit: -8_000 }])));
  expect(now()).toEqual([1_205_400, 0, 0, 11_509, -6_109, "2027-03-12"]);

  // 416.67 and 20% is 500.00, the way the extra is priced on a phone.
  const four = draft([{ unit: 41_667 }]);
  await save(four);
  await risk(four);
  expect(now()).toEqual([1_205_400, 0, 50_000, 11_509, -6_109, "2027-03-12"]);
  await answer(await send({ ...four, rev: 2 }));
  expect(now()).toEqual([1_255_400, 0, 0, 11_509, 43_891, "2027-03-12"]);
  expect(jobPage(businessIdOf(owner), jobId).extras.map((extra) => extra.number)).toEqual([1, 2, 3, 4]);
});

it("never counts or bills a change until it is signed", async () => {
  const owner = await makeAccount();
  const jobId = await makeJob(owner);
  const { draft, next, save, send, answer, bill } = phone(owner, jobId);
  const one = draft([{ unit: 10_000 }], 1);
  await answer(await send(one));
  const total = () => ledger(owner, jobId)[0];
  const inForce = () => jobPage(businessIdOf(owner), jobId).extras[0]!.approved;
  const signed = { number: 1, title: one.content.description, totalMinor: 12_000, currency: one.content.money.currency };

  const two = next(one, [{ unit: 15_000 }], 3);
  await save(two);
  expect([total(), inForce()]).toEqual([1_212_000, expect.objectContaining(signed)]);
  const link = await send(two);
  expect([total(), inForce()]).toEqual([1_212_000, expect.objectContaining(signed)]);
  expect((await bill(one, { billed: true, totalMinor: 18_000 })).status).toBe(409);
  await answer(link, "declined");
  expect([total(), inForce()]).toEqual([1_212_000, expect.objectContaining(signed)]);

  const cancel = { ...next(two, [], 0), cancels: true };
  const cancelLink = await send(cancel);
  expect([total(), inForce()]).toEqual([1_212_000, expect.objectContaining(signed)]);
  await answer(cancelLink);
  expect([total(), inForce()]).toEqual([1_200_000, expect.objectContaining({ number: 3, totalMinor: 0 })]);
});

it("marks only what is signed and shown, and undoes one mark at a time", async () => {
  const owner = await makeAccount();
  const jobId = await makeJob(owner);
  const { draft, next, send, answer, bill } = phone(owner, jobId);
  const one = draft([{ unit: 10_000 }]);
  const link = await send(one);
  expect((await bill(one, { billed: true, totalMinor: 12_000 })).status).toBe(409);
  await answer(link);
  expect((await bill(one, { billed: true, totalMinor: 11_999 })).status).toBe(409);
  expect((await bill(one, { billed: true })).status).toBe(422);
  expect((await bill(one, { billed: true, totalMinor: 12_000 }, await makeAccount("Other"))).status).toBe(404);
  const billed = async (body: object) => ((await (await bill(one, body)).json()) as { billedMinor: number }).billedMinor;
  expect(await billed({ billed: true, totalMinor: 12_000 })).toBe(12_000);
  expect(await billed({ billed: true, totalMinor: 12_000 })).toBe(12_000);
  await answer(await send(next(one, [{ unit: 15_000 }], 0)));
  expect(await billed({ billed: true, totalMinor: 18_000 })).toBe(18_000);
  expect(await billed({ billed: false })).toBe(12_000);
  expect(await billed({ billed: false })).toBe(0);
  expect(await billed({ billed: false })).toBe(0);
  const page = extraPage(businessIdOf(owner), one.extraId);
  expect(page.billedAt).toBeNull();
  expect(page.history.map((line) => line.text).filter((text) => /bill/i.test(text!))).toEqual([
    "Marked as billed at GBP\u00a0120.00", "Marked as billed at GBP\u00a0180.00", "Last billed mark taken off", "Last billed mark taken off",
  ]);
  expect(chainHolds(eventsOf(getDb(), one.extraId))).toBe(true);
});

it("says where each extra stands with the bills", () => {
  expect(billingNote(0, 0, "EUR")).toBeNull();
  expect(billingNote(500, 0, "EUR")).toBe("Not billed yet");
  expect(billingNote(500, 500, "EUR")).toBe("Billed");
  expect(billingNote(700, 500, "EUR")).toBe("EUR\u00a02.00 more to bill");
  expect(billingNote(0, 500, "EUR")).toBe("EUR\u00a05.00 to take off a bill");
  expect(billingNote(-500, 0, "EUR")).toBe("Not taken off a bill yet");
  expect(billingNote(-500, -500, "EUR")).toBe("Billed");
});
