import { riskInput } from "@/lib/schemas";
import { ownerRoute, readJson } from "@/server/api";
import { startAtOwnRisk } from "@/server/extras";

export const POST = ownerRoute<{ id: string }>(async ({ request, session, params }) => {
  const { decidedBy } = await readJson(request, riskInput);
  return startAtOwnRisk(session.businessId, params.id, decidedBy);
});
