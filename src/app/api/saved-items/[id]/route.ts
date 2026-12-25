import { savedItemPatch } from "@/lib/schemas";
import { ownerRoute, readJson } from "@/server/api";
import { updateSavedItem } from "@/server/saved-items";

export const PATCH = ownerRoute<{ id: string }>(async ({ request, session, params }) => ({
  item: updateSavedItem(session.businessId, params.id, await readJson(request, savedItemPatch)),
}));
