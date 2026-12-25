import type { EventType } from "@/server/events";
import { formatMoney } from "./money";

type Payload = { version?: number; by?: string; body?: string; method?: string; said?: string; minor?: number; currency?: string };

/** One line of an extra's history in plain words. Null for steps that only matter to the record itself. */
export function historyLine(type: EventType, { version, by, body, method, said, minor, currency }: Payload, clientName: string | null): string | null {
  const client = clientName || "The client";
  const how = method === "link" ? "by private link" : "on the contractor's phone";
  switch (type) {
    case "locked":
      return null;
    case "sent":
      return `Private link made for version ${version}`;
    case "link_off":
      return `Link to version ${version} turned off`;
    case "seen":
      return `${client} opened version ${version}`;
    case "question":
      return `${client} asked: ${body}`;
    case "answer":
      return `Answered: ${body}`;
    case "approved":
      return `${by} signed version ${version} ${how}`;
    case "declined":
      return `${by} declined version ${version} ${how}`;
    case "late_answer":
      return `${by} ${said === "approved" ? "signed" : "declined"} version ${version} after it already had an answer, so the first answer stands`;
    case "offline_overlap":
      return `Signed without signal while the extra was changed elsewhere, so it was saved as version ${version}`;
    case "new_version":
      return `Version ${version} started`;
    case "risk":
      return `${by} decided to start without approval`;
    case "billed":
      return `Marked as billed at ${formatMoney(minor!, currency!)}`;
    case "not_billed":
      return "Last billed mark taken off";
  }
}
