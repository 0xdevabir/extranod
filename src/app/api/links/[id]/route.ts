import { ownerRoute } from "@/server/api";
import { turnOffLink } from "@/server/links";

export const DELETE = ownerRoute<{ id: string }>(({ session, params }) => turnOffLink(session.businessId, params.id));
