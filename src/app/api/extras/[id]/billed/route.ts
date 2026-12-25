import { billedInput } from "@/lib/schemas";
import { ownerRoute, readJson } from "@/server/api";
import { markBilled, undoBilled } from "@/server/billing";

export const POST = ownerRoute<{ id: string }>(async ({ request, session, params }) => {
  const input = await readJson(request, billedInput);
  return input.billed ? markBilled(session.businessId, params.id, input.totalMinor) : undoBilled(session.businessId, params.id);
});
