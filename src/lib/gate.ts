import { formatMoney } from "./money";
import type { VersionStatus } from "./types";

export type GateInput = {
  latest: { number: number; status: VersionStatus; cancels: boolean; totalMinor: number };
  /** The signed version in force. It can be older than the latest one. */
  approved: { number: number; totalMinor: number; currency: string } | null;
  ownRisk: { decidedBy: string } | null;
  clientName: string | null;
};

export type Gate = {
  state: "stop" | "go" | "risk";
  /** The big word on the plate. */
  word: "STOP" | "GO" | "STARTED AT OWN RISK";
  /** What follows the word. */
  phrase: string;
  /** One line of plain detail under it. */
  detail: string;
};

/** Which version the title and price beside a plate belong to. */
export function versionText(latest: { number: number }, approved: { number: number } | null): string {
  if (approved && approved.number !== latest.number) return `, version ${approved.number}, signed`;
  return latest.number > 1 ? `, version ${latest.number}` : "";
}

/** The work gate. Only a signature ever makes it green, and only for the amount that was signed. */
export function gateFor({ latest, approved, ownRisk, clientName }: GateInput): Gate {
  const client = clientName?.trim() || "the client";
  const Client = clientName?.trim() || "The client";

  if (latest.status === "approved") {
    if (latest.cancels) {
      return { state: "stop", word: "STOP", phrase: "cancelled", detail: `${Client} signed to cancel this. Don't do the work.` };
    }
    return { state: "go", word: "GO", phrase: "approved", detail: `${Client} signed. You can do this work.` };
  }

  const waitingFor =
    latest.status === "sent"
      ? `Waiting for ${client}`
      : latest.status === "declined"
        ? `${Client} said no`
        : "Not sent to the client yet";

  // Both amounts, each with what it is, so a new price is never taken for the signed one.
  let amounts = "";
  if (approved) {
    const priced = latest.totalMinor !== 0 || latest.status !== "draft";
    const change = latest.cancels
      ? `The request to cancel it in version ${latest.number}`
      : `Version ${latest.number}${priced ? ` at ${formatMoney(latest.totalMinor, approved.currency)}` : ""}`;
    amounts = `${Client} signed ${formatMoney(approved.totalMinor, approved.currency)}. ${change} is not approved. `;
  }

  if (ownRisk) {
    return {
      state: "risk",
      word: "STARTED AT OWN RISK",
      phrase: "not approved",
      detail: `${ownRisk.decidedBy} decided to start. ${amounts}${waitingFor}.`,
    };
  }
  if (approved) {
    return {
      state: "go",
      word: "GO",
      phrase: `for version ${approved.number} only`,
      detail: `${amounts}${waitingFor}.`,
    };
  }
  return { state: "stop", word: "STOP", phrase: "not approved", detail: `${waitingFor}.` };
}
