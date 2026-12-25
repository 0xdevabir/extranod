import { describe, expect, it } from "vitest";
import { approvedView, type DraftContent } from "@/lib/draft";
import type { LocalDraft, SignedItem } from "@/lib/offline/db";
import { mergeExtras, totalsOf } from "@/lib/offline/merge";
import type { AppState } from "@/lib/offline/store";

const content = (description: string, unitMinor: number): DraftContent => ({
  description,
  reason: "client_asked",
  addedDays: 0,
  money: { currency: "EUR", taxMode: "none", taxName: "VAT", taxRateMilliPct: 0 },
  lines: [{ id: "a", description, unit: "", qtyMilli: 1000, unitMinor, markupMilliPct: 0, taxable: true }],
  photoIds: [`photo of ${description}`],
});
const job = { id: "job", originalMinor: 1_000_000, plannedFinish: null };
const at = "2027-01-05T10:00:00.000Z";
const v1 = content("Heating mat", 50_430);
const v2 = content("Heating mat, up to the window", 69_495);

const draft = (over: Partial<LocalDraft> = {}): LocalDraft => ({
  id: "x", versionId: "v2", jobId: job.id, rev: 2, syncedRev: 0, content: v2, createdAt: at, updatedAt: at, awaitingPhoto: false, untouched: false, cancels: false, problem: null, ...over,
});
/** The server's list with version 1 signed, and maybe version 2 on top. */
function boot(status: "approved" | "sent" | "draft" = "approved"): AppState["boot"] {
  const [number, latest] = status === "approved" ? [1, v1] : [2, v2];
  const totalMinor = latest.lines[0]!.unitMinor;
  return {
    extras: [{
      id: "x", jobId: job.id, number: 3, createdAt: at, ownRisk: null, billedMinor: 0, link: null, openQuestions: 0, unseenAnswer: true,
      answered: { number: 1, title: "Heating mat", decision: "approved" },
      latest: { id: `v${number}`, number, status, cancels: false, title: latest.description, totalMinor, content: latest },
      approved: approvedView(1, v1, { totalMinor: 50_430, addedDays: 0 }),
    }],
  } as unknown as AppState["boot"];
}
const answer = (decision: "approved" | "declined") =>
  ({ extraId: "x", createdAt: at, done: false, draft: draft(), body: { versionId: "v2", cancels: false, decision, shown: { totalMinor: 69_495 } } }) as unknown as SignedItem;
const merge = (over: Partial<Parameters<typeof mergeExtras>[0]>) => mergeExtras({ boot: boot(), drafts: [], signed: [], removed: [], ...over });

const signed = { number: 1, title: "Heating mat", photoId: "photo of Heating mat", totalMinor: 50_430, currency: "EUR" };

describe("extras on a phone without signal", () => {
  it.each([
    ["sent", { boot: boot("sent") }],
    ["being changed here", { drafts: [draft()] }],
    ["declined here", { signed: [answer("declined")] }],
  ])("keeps the signed version and total while version 2 is %s", (_, state) => {
    const rows = merge(state);
    expect(rows[0]).toMatchObject({ latest: { number: 2 }, totalMinor: 69_495, approved: signed });
    expect(totalsOf(job, rows).newTotalMinor).toBe(1_050_430);
  });

  it("still says which version the unseen answer was for", () => {
    for (const state of [{ boot: boot("sent") }, { drafts: [draft()] }]) {
      expect(merge(state)[0]).toMatchObject({ unseenAnswer: true, answered: { number: 1, title: "Heating mat" } });
    }
  });

  it("moves to version 2 once it is signed here", () => {
    const rows = merge({ signed: [answer("approved")] });
    expect(rows[0]!.approved).toMatchObject({ number: 2, title: v2.description, totalMinor: 69_495 });
    expect(totalsOf(job, rows).newTotalMinor).toBe(1_069_495);
  });

  it("goes back to the signed version when the change is deleted", () => {
    const rows = merge({ boot: boot("draft"), removed: ["x"] });
    expect(rows[0]).toMatchObject({ title: "Heating mat", totalMinor: 50_430, latest: { number: 1, status: "approved", cancels: false } });
    expect(totalsOf(job, rows).waitingMinor).toBe(0);
  });
});
