import { syncInput } from "@/lib/schemas";
import { ownerRoute, readJson } from "@/server/api";
import { discardDraft, saveDraft } from "@/server/extras";
import { decideOnPhone } from "@/server/records";

/** One change from a phone. Every kind is safe to send twice, because a reply can be lost after the work is done. */
export const POST = ownerRoute(async ({ request, session }) => {
  const input = await readJson(request, syncInput);
  switch (input.type) {
    case "save_draft":
      return saveDraft(session.businessId, input);
    case "discard_draft":
      return discardDraft(session.businessId, input.extraId);
    case "decide":
      return decideOnPhone(session.businessId, input);
  }
});
