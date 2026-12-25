import { publicRoute } from "@/server/api";
import { endSession, sessionFromRequest } from "@/server/auth";

export const POST = publicRoute(({ request }) => {
  const session = sessionFromRequest(request);
  return Response.json({ ok: true }, session ? { headers: { "Set-Cookie": endSession(session) } } : undefined);
});
