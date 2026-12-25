import { ownerRoute } from "@/server/api";
import { markOpened } from "@/server/extras";

/** The owner has looked at the client's answer, so it no longer counts under "Needs you". */
export const POST = ownerRoute<{ id: string }>(({ session, params }) => markOpened(session.businessId, params.id));
