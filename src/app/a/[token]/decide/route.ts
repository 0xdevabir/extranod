import { linkDecideInput } from "@/lib/schemas";
import { publicRoute, readJson } from "@/server/api";
import { sessionFromRequest } from "@/server/auth";
import { decideByLink } from "@/server/links";
import { limitLink } from "@/server/rate-limit";

export const POST = publicRoute<{ token: string }>(async ({ request, params }) => {
  limitLink(request.headers, params.token);
  const input = await readJson(request, linkDecideInput);
  return decideByLink(params.token, sessionFromRequest(request)?.businessId ?? null, input);
});
