import { linkInput } from "@/lib/schemas";
import { ownerRoute, readJson } from "@/server/api";
import { createLink } from "@/server/links";

export const POST = ownerRoute<{ id: string }>(async ({ request, session, params }) =>
  createLink(session.businessId, params.id, (await readJson(request, linkInput)).rev),
);
