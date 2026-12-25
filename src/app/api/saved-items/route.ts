import { savedItemInput } from "@/lib/schemas";
import { ownerRoute, readJson } from "@/server/api";
import { createSavedItem } from "@/server/saved-items";

export const POST = ownerRoute(async ({ request, session }) =>
  Response.json({ item: createSavedItem(session.businessId, await readJson(request, savedItemInput)) }, { status: 201 }),
);
