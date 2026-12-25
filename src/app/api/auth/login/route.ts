import { loginInput } from "@/lib/schemas";
import { login } from "@/server/accounts";
import { publicRoute, readJson } from "@/server/api";
import { startSession } from "@/server/auth";

export const POST = publicRoute(async ({ request }) => {
  const input = await readJson(request, loginInput);
  const { userId } = await login(input.email, input.password);
  return Response.json({ userId }, { headers: { "Set-Cookie": startSession(userId) } });
});
