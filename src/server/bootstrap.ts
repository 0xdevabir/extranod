import "server-only";
import { businessView } from "./accounts";
import type { Session } from "./auth";
import { isLocalAddress } from "./env";

/** Everything the capture page keeps on the phone so it can work without signal. */
export function bootstrap(session: Session) {
  return {
    userId: session.userId,
    business: businessView(session.business),
    linksAreLocal: isLocalAddress(),
  };
}
export type Bootstrap = ReturnType<typeof bootstrap>;
