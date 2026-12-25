import { ownerRoute } from "@/server/api";
import { checkRecord } from "@/server/check";

export const GET = ownerRoute<{ id: string }>(({ session, params }) => checkRecord(session.businessId, params.id));
