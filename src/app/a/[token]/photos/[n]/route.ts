import { publicRoute } from "@/server/api";
import { notFound } from "@/server/errors";
import { linkPhoto } from "@/server/links";

/** Photos by their place on this one version, so a link never reveals a photo's real id. */
export const GET = publicRoute<{ token: string; n: string }>(({ request, params }) => {
  if (!/^[1-9]$/.test(params.n)) throw notFound();
  return linkPhoto(params.token, Number(params.n), new URL(request.url).searchParams.get("size") === "thumb" ? "thumb" : "full");
});
