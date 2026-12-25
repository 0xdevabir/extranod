import { publicRoute } from "@/server/api";
import { sessionFromRequest } from "@/server/auth";
import { markSeen } from "@/server/links";
import { hitByIp } from "@/server/rate-limit";

/** Sent by the page after it has been visible for two seconds. Fetching the page alone never counts. */
export const POST = publicRoute<{ token: string }>(({ request, params }) => {
  hitByIp("linkView", request.headers);
  return markSeen(params.token, sessionFromRequest(request)?.businessId ?? null);
});
