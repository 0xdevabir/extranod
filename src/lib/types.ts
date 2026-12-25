export type VersionStatus = "draft" | "sent" | "approved" | "declined" | "superseded";
export type Decision = "approved" | "declined";
export type Reason = "client_asked" | "hidden_problem" | "design_change";

export const REASONS: Record<Reason, string> = {
  client_asked: "Client asked for it",
  hidden_problem: "Hidden problem found",
  design_change: "Design change",
};
