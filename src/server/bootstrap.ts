import "server-only";
import { businessView } from "./accounts";
import type { Session } from "./auth";
import { isLocalAddress } from "./env";
import { listExtras } from "./extras";
import { jobView, listJobs } from "./jobs";
import { listSavedItems } from "./saved-items";

/** Everything the capture page keeps on the phone so it can work without signal. */
export function bootstrap(session: Session) {
  return {
    userId: session.userId,
    business: businessView(session.business),
    linksAreLocal: isLocalAddress(),
    jobs: listJobs(session.businessId).map(jobView),
    savedItems: listSavedItems(session.businessId),
    extras: listExtras(session.businessId),
  };
}
export type Bootstrap = ReturnType<typeof bootstrap>;
