import type { DecisionView } from "@/server/records";
import { LocalTime } from "./local-time";
import { SignatureLines } from "./signature-pad";

const METHODS = { link: "By private link", contractor_phone: "On the contractor's phone" } as const;

/** Who answered, how and when, with the signature itself. */
export function SignedBlock({ decision, clientName }: { decision: DecisionView; clientName: string | null }) {
  const { signature, signerName } = decision;
  return (
    <section className="break-inside-avoid border-t-4 border-ink pt-4">
      <h2 className="text-xl">{decision.decision === "approved" ? "Signed" : "Declined"}</h2>
      <p className="mt-1">{decision.statement}</p>
      {decision.declineReason && (
        <p className="mt-3 border-l-8 border-ink bg-white px-4 py-3 break-words [overflow-wrap:anywhere] whitespace-pre-line">{decision.declineReason}</p>
      )}
      {signature?.kind === "drawn" && (
        <svg viewBox="0 0 1000 400" className="mt-3 w-full max-w-sm border-b-2 border-ink bg-white" role="img" aria-label={`Signature of ${signerName}`}>
          <SignatureLines strokes={signature.strokes} />
        </svg>
      )}
      {signature?.kind === "typed" && <p className="mt-3 max-w-sm border-b-2 border-ink bg-white px-4 py-6 text-2xl break-words">{signerName}</p>}
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-5 gap-y-1">
        <dt>Name</dt>
        <dd className="font-bold [overflow-wrap:anywhere]">
          {signerName}
          {clientName && clientName !== signerName && <span className="font-normal"> (the job is for {clientName})</span>}
        </dd>
        <dt>How</dt>
        <dd>
          {METHODS[decision.method]}
          {signature?.kind === "typed" && ", with a typed name"}
        </dd>
        <dt>When</dt>
        <dd>
          <LocalTime at={decision.deviceAt} />
        </dd>
      </dl>
    </section>
  );
}
