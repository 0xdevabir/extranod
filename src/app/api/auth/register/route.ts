import { registerInput } from "@/lib/schemas";
import { register } from "@/server/accounts";
import { publicRoute, readJson } from "@/server/api";
import { startSession } from "@/server/auth";
import { hitByIp } from "@/server/rate-limit";

export const POST = publicRoute(async ({ request }) => {
  hitByIp("register", request.headers);
  const { userId } = await register(await readJson(request, registerInput));
  return Response.json({ userId }, { status: 201, headers: { "Set-Cookie": startSession(userId) } });
});
