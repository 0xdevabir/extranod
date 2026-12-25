import { businessInput } from "@/lib/schemas";
import { businessView, updateBusiness } from "@/server/accounts";
import { ownerRoute, readJson } from "@/server/api";

export const PATCH = ownerRoute(async ({ request, session }) => ({
  business: businessView(updateBusiness(session.businessId, await readJson(request, businessInput))),
}));
