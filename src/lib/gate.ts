import type { VersionStatus } from "./types";

export type GateInput = {
  latest: { number: number; status: VersionStatus; cancels: boolean };
  approvedNumber: number | null;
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

/** The work gate. Only a signature ever makes it green. */
export function gateFor({ latest, approvedNumber, ownRisk, clientName }: GateInput): Gate {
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

  if (ownRisk) {
    return {
      state: "risk",
      word: "STARTED AT OWN RISK",
      phrase: "not approved",
      detail: `${ownRisk.decidedBy} decided to start. ${waitingFor}.`,
    };
  }
  if (approvedNumber !== null) {
    return {
      state: "go",
      word: "GO",
      phrase: `for version ${approvedNumber} only`,
      detail: `The change in version ${latest.number} is not approved. ${waitingFor}.`,
    };
  }
  return { state: "stop", word: "STOP", phrase: "not approved", detail: `${waitingFor}.` };
}
