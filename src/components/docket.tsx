import { daysText } from "@/lib/draft";
import { formatMoney } from "@/lib/money";
import { changesFrom, SMALL_PRINT, type RecordContent } from "@/lib/record";
import { REASONS } from "@/lib/types";
import type { DecisionView } from "@/server/records";
import { PriceTable } from "./client-view";
import { LocalTime } from "./local-time";
import { SignatureLines } from "./signature-pad";

/** A sheet of paper on the screen, and just the page when it is printed. */
export function Sheet({ children }: { children: React.ReactNode }) {
  return <article className="sheet">{children}</article>;
}

export function SheetHead({ business, phone, title, corner, demo }: { business: string; phone: string | null; title: string; corner?: React.ReactNode; demo: boolean }) {
  return (
    <header className="border-b-4 border-ink pb-3">
      {demo && <p className="sign mb-3 border-4 border-ink px-3 py-1 text-center text-xl">DEMO, not a real record</p>}
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <p className="sign text-xl leading-tight [overflow-wrap:anywhere]">{business}</p>
          {phone && <p>{phone}</p>}
        </div>
        {corner && <p className="sign text-xl leading-tight">{corner}</p>}
      </div>
      <h1 className="mt-3 text-2xl">{title}</h1>
    </header>
  );
}

export function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[6rem_1fr] gap-x-3 border-b border-kerb py-1.5 sm:grid-cols-[8.5rem_1fr] print:grid-cols-[8.5rem_1fr] print:py-1">
      <dt>{label}</dt>
      <dd className="min-w-0 font-bold [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

const TITLES = {
  approved: ["Extra work, approved", "Extra work, cancelled"],
  declined: ["Extra work, declined", "Request to cancel, declined"],
} as const;
const METHODS = { link: "By private link", contractor_phone: "On the contractor's phone" } as const;

type Props = {
  record: RecordContent;
  decision: DecisionView;
  photos: string[];
  replacedBy: number | null;
  demo: boolean;
};

/** One answered version with everything both sides need to keep. The contractor and the client print the same page. */
export function Docket({ record, decision, photos, replacedBy, demo }: Props) {
  const { currency, cancels, replaces, addedDays } = record;
  const { signature, signerName } = decision;
  const approved = decision.decision === "approved";
  return (
    <Sheet>
      <SheetHead
        business={record.businessName}
        phone={record.businessPhone}
        title={TITLES[decision.decision][cancels ? 1 : 0]}
        corner={`Extra ${record.extraNumber}, version ${record.versionNumber}`}
        demo={demo}
      />
      <dl>
        <Fact label="Job">{record.jobName}</Fact>
        {record.clientName && <Fact label="Client">{record.clientName}</Fact>}
        <Fact label="Why">{REASONS[record.reason]}</Fact>
        {!cancels && <Fact label={addedDays < 0 ? "Days saved" : "Days added"}>{addedDays ? daysText(addedDays) : "None"}</Fact>}
      </dl>
      <h2 className="mt-4 text-lg [overflow-wrap:anywhere] whitespace-pre-line">{record.description}</h2>
      {replaces && (
        <p className="mt-1">
          {cancels ? "Cancels" : "Replaces"} version {replaces.number}, signed at {formatMoney(replaces.totalMinor, currency)}. {!cancels && changesFrom(replaces, record)}
        </p>
      )}
      {photos.length > 0 && (
        <ul className={`sheet-photos ${photos.length === 1 ? "sheet-photo-single" : ""}`}>
          {photos.map((url, i) => (
            <li key={url}>
              <img src={url} alt={`Photo ${i + 1} of ${photos.length}`} />
            </li>
          ))}
        </ul>
      )}
      {!cancels && (
        <div className="mt-2">
          <PriceTable shown={record} />
        </div>
      )}
      <section className="mt-3 break-inside-avoid">
        <h2 className="text-lg">{approved ? "Signed" : "Declined"}</h2>
        <p>{decision.statement}</p>
        {decision.declineReason && (
          <p className="mt-1 [overflow-wrap:anywhere] whitespace-pre-line">
            <strong>Reason given</strong> {decision.declineReason}
          </p>
        )}
        <div className="mt-2 grid gap-x-8 sm:grid-cols-[14rem_1fr] print:grid-cols-[14rem_1fr]">
          {signature && (
            <div className="self-end border-b-2 border-ink">
              {signature.kind === "drawn" ? (
                <svg viewBox="0 0 1000 400" className="w-full" role="img" aria-label={`Signature of ${signerName}`}>
                  <SignatureLines strokes={signature.strokes} />
                </svg>
              ) : (
                <p className="py-3 text-xl [overflow-wrap:anywhere]">{signerName}</p>
              )}
            </div>
          )}
          <dl className={signature ? "" : "col-span-full"}>
            <Fact label="Name">{signerName}</Fact>
            <Fact label="How">
              {METHODS[decision.method]}
              {signature?.kind === "typed" && ", with a typed name"}
            </Fact>
            <Fact label="Phone's clock">
              <LocalTime at={decision.deviceAt} zone />
            </Fact>
            <Fact label="Received">
              <LocalTime at={decision.receivedAt} zone />
            </Fact>
            {approved && <Fact label={cancels ? "Job total without it" : "Job total with it"}>{formatMoney(decision.shownJobTotalMinor, currency)}</Fact>}
          </dl>
        </div>
      </section>
      {replacedBy && <p className="mt-3 font-bold">Version {replacedBy} has been signed since and takes the place of this one.</p>}
      <footer className="mt-4 break-inside-avoid border-t-2 border-ink pt-2">
        <p>
          <strong>Fingerprint</strong> <span className="[overflow-wrap:anywhere]">{decision.recordHash}</span>
        </p>
        <p className="mt-1 text-sm">
          Made from the text, prices, photos, signature and times of this version. Two copies with the same fingerprint are the same record. {SMALL_PRINT}
        </p>
      </footer>
    </Sheet>
  );
}
