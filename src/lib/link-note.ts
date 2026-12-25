type LinkState = { seenAt: string | null; expiresAt: string; off: boolean };

/** How a private link is doing, in one sentence. */
export function linkNote(link: LinkState | null, openQuestions: number, now = Date.now()): string {
  if (openQuestions) return "They asked you a question.";
  if (!link || link.off) return "The link is off. Send a new one.";
  if (Date.parse(link.expiresAt) <= now) return "The link has expired. Send a new one.";
  return link.seenAt ? "They have opened the link." : "They haven't opened the link yet.";
}

export const shareText = (businessName: string, jobName: string) =>
  `${businessName}: please look at extra work on ${jobName}, and approve or decline it before we start.`;
