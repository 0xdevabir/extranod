import { describe, expect, it } from "vitest";
import { gateFor, type GateInput, versionText } from "@/lib/gate";
import { addDays, jobTotals, type LedgerExtra } from "@/lib/ledger";

const job = { originalMinor: 1200000, plannedFinish: "2027-03-10" };
const approvedV1 = { totalMinor: 11509, addedDays: 1 };
const approvedV2 = { totalMinor: 15000, addedDays: 2 };
const extra = (over: Partial<LedgerExtra>): LedgerExtra => ({ approved: null, latest: { status: "draft", totalMinor: 0 }, ownRisk: false, billedMinor: 0, ...over });

const e1v1sent = extra({ latest: { status: "sent", totalMinor: 11509 } });
const e1v1 = extra({ approved: approvedV1, latest: { status: "approved", totalMinor: 11509 } });
const e1billed = { ...e1v1, billedMinor: 11509 };
const e1v2sent = { ...e1billed, latest: { status: "sent" as const, totalMinor: 15000 } };
const e1v2declined = { ...e1billed, latest: { status: "declined" as const, totalMinor: 15000 } };
const e1v2 = { ...e1billed, approved: approvedV2, latest: { status: "approved" as const, totalMinor: 15000 } };
const e2 = extra({ latest: { status: "declined", totalMinor: 24000 } });
const e3 = extra({ approved: { totalMinor: -9600, addedDays: 0 }, latest: { status: "approved", totalMinor: -9600 } });
const e4risk = extra({ latest: { status: "draft", totalMinor: 50000 }, ownRisk: true });
const e4 = extra({ approved: { totalMinor: 50000, addedDays: 0 }, latest: { status: "approved", totalMinor: 50000 }, ownRisk: true });

const steps: [string, LedgerExtra[], number, number, number, number, number, string][] = [
  ["1 job created", [], 1200000, 0, 0, 0, 0, "2027-03-10"],
  ["2 v1 sent", [e1v1sent], 1200000, 11509, 0, 0, 0, "2027-03-10"],
  ["3 v1 approved", [e1v1], 1211509, 0, 0, 0, 11509, "2027-03-11"],
  ["4 billed", [e1billed], 1211509, 0, 0, 11509, 0, "2027-03-11"],
  ["5 v2 sent", [e1v2sent], 1211509, 3491, 0, 11509, 0, "2027-03-11"],
  ["5b v2 declined returns to step 4", [e1v2declined], 1211509, 0, 0, 11509, 0, "2027-03-11"],
  ["6 v2 approved", [e1v2], 1215000, 0, 0, 11509, 3491, "2027-03-12"],
  ["7 extra 2 declined", [e1v2, e2], 1215000, 0, 0, 11509, 3491, "2027-03-12"],
  ["8 credit approved", [e1v2, e2, e3], 1205400, 0, 0, 11509, -6109, "2027-03-12"],
  ["9 started at own risk", [e1v2, e2, e3, e4risk], 1205400, 0, 50000, 11509, -6109, "2027-03-12"],
  ["10 approved", [e1v2, e2, e3, e4], 1255400, 0, 0, 11509, 43891, "2027-03-12"],
];

describe("job totals", () => {
  it.each(steps)("%s", (_n, extras, newTotalMinor, waitingMinor, atRiskMinor, billedMinor, unbilledMinor, newFinish) => {
    expect(jobTotals(job, extras)).toMatchObject({ newTotalMinor, waitingMinor, atRiskMinor, billedMinor, unbilledMinor, newFinish });
  });

  it("counts an extra that is both waiting and at risk in both, but never in the total", () => {
    const both = extra({ latest: { status: "sent", totalMinor: 700 }, ownRisk: true });
    expect(jobTotals(job, [both])).toMatchObject({ waitingMinor: 700, atRiskMinor: 700, newTotalMinor: 1200000 });
  });

  it("moves dates by calendar days across months, leap days and clock changes", () => {
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2027-03-27", 2)).toBe("2027-03-29");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
    expect(jobTotals({ originalMinor: 1, plannedFinish: null }, [e1v1]).newFinish).toBeNull();
  });
});

describe("work gate", () => {
  const input = (over: Partial<GateInput>): GateInput => ({
    latest: { number: 1, status: "draft", cancels: false, totalMinor: 69495 }, approved: null, ownRisk: null, clientName: "Anna", ...over,
  });
  const latest = (status: GateInput["latest"]["status"], number = 1, cancels = false) => ({ number, status, cancels, totalMinor: cancels ? 0 : 69495 });
  const signed = (number: number) => ({ number, totalMinor: 50430, currency: "EUR" });

  it("stays red until there is a signature", () => {
    expect(gateFor(input({}))).toMatchObject({ state: "stop", word: "STOP", phrase: "not approved", detail: "Not sent to the client yet." });
    expect(gateFor(input({ latest: latest("sent") })).detail).toBe("Waiting for Anna.");
    expect(gateFor(input({ latest: latest("declined") }))).toMatchObject({ state: "stop", detail: "Anna said no." });
    expect(gateFor(input({ latest: latest("sent"), clientName: " " })).detail).toBe("Waiting for the client.");
  });
  it("turns green when signed, even if work started early", () => {
    expect(gateFor(input({ latest: latest("approved"), approved: signed(1) }))).toMatchObject({ state: "go", word: "GO", phrase: "approved" });
    expect(gateFor(input({ latest: latest("approved"), approved: signed(1), ownRisk: { decidedBy: "Marek" } })).state).toBe("go");
  });
  it("limits green to the signed version and its price while a change waits", () => {
    for (const status of ["draft", "sent", "declined"] as const) {
      const gate = gateFor(input({ latest: latest(status, 2), approved: signed(1) }));
      expect(gate).toMatchObject({ state: "go", phrase: "for version 1 only" });
      expect(gate.detail).toContain("Anna signed EUR\u00a0504.30. Version 2 at EUR\u00a0694.95 is not approved.");
    }
    expect(gateFor(input({ latest: latest("sent", 2, true), approved: signed(1) })).detail).toBe(
      "Anna signed EUR\u00a0504.30. The request to cancel it in version 2 is not approved. Waiting for Anna.",
    );
  });
  it("gives no amount for a change that isn't priced yet", () => {
    const change = { ...latest("draft", 2), totalMinor: 0 };
    expect(gateFor(input({ latest: change, approved: signed(1) })).detail).toBe("Anna signed EUR\u00a0504.30. Version 2 is not approved. Not sent to the client yet.");
  });
  it("ties the amount beside the plate to the signed version", () => {
    expect(versionText({ number: 1 }, null)).toBe("");
    expect(versionText({ number: 2 }, null)).toBe(", version 2");
    expect(versionText({ number: 2 }, { number: 2 })).toBe(", version 2");
    expect(versionText({ number: 3 }, { number: 1 })).toBe(", version 1, signed");
  });
  it("keeps own risk red in every unsigned state", () => {
    for (const status of ["draft", "sent", "declined"] as const) {
      expect(gateFor(input({ latest: latest(status), ownRisk: { decidedBy: "Marek" } }))).toMatchObject({
        state: "risk", word: "STARTED AT OWN RISK", phrase: "not approved",
      });
    }
    expect(gateFor(input({ latest: latest("sent", 2), approved: signed(1), ownRisk: { decidedBy: "Marek" } }))).toMatchObject({
      state: "risk",
      detail: "Marek decided to start. Anna signed EUR\u00a0504.30. Version 2 at EUR\u00a0694.95 is not approved. Waiting for Anna.",
    });
  });
  it("tells the crew to stop when a cancellation is signed", () => {
    expect(gateFor(input({ latest: latest("approved", 2, true), approved: signed(2) }))).toMatchObject({ state: "stop", phrase: "cancelled" });
  });
});
