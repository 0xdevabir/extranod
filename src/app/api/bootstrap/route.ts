import { ownerRoute } from "@/server/api";
import { bootstrap } from "@/server/bootstrap";

export const GET = ownerRoute(({ session }) => bootstrap(session));
