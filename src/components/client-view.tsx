import { daysText, quantityText, taxLabel } from "@/lib/draft";
import { formatMoney } from "@/lib/money";
import { changesFrom, type Shown } from "@/lib/record";
import { REASONS } from "@/lib/types";

/** Written for a client: the contractor's own words for the reason read oddly to them. */
const WHY: Record<Shown["reason"], string> = {
  client_asked: "You asked for this",
  hidden_problem: REASONS.hidden_problem,
  design_change: REASONS.design_change,
};

type Priced = Pick<Shown, "currency" | "lines" | "taxMode" | "taxName" | "taxRateMilliPct" | "netMinor" | "taxMinor" | "totalMinor">;

export function PriceTable({ shown }: { shown: Priced }) {
  const { currency, lines, taxMode } = shown;
  const taxed = taxMode !== "none";
  const mixed = taxed && lines.some((line) => !line.taxable);
  return (
    <table className="w-full">
      <thead className="sr-only">
        <tr>
          <th scope="col">Item</th>
          <th scope="col">Amount</th>
        </tr>
      </thead>
      <tbody>
        {lines.map((line, i) => (
          <tr key={i} className="border-b border-kerb align-baseline">
            <td className="py-2.5 pr-4 break-words [overflow-wrap:anywhere]">
              {line.description}
              {quantityText(line) && <span className="block text-sm">{quantityText(line)}</span>}
              {mixed && !line.taxable && <span className="block text-sm">No {shown.taxName}</span>}
            </td>
            <td className="figures py-2.5 text-right text-lg">{formatMoney(line.amountMinor, currency)}</td>
          </tr>
        ))}
        {taxed && taxMode === "exclusive" && (
          <>
            {lines.length > 1 && (
              <tr className="align-baseline">
                <td className="pt-2.5 pr-4">Before {shown.taxName}</td>
                <td className="figures pt-2.5 text-right text-lg">{formatMoney(shown.netMinor, currency)}</td>
              </tr>
            )}
            <tr className="align-baseline">
              <td className="py-2.5 pr-4">{taxLabel(shown)}</td>
              <td className="figures py-2.5 text-right text-lg">{formatMoney(shown.taxMinor, currency)}</td>
            </tr>
          </>
        )}
      </tbody>
      <tfoot>
        <tr className="border-t-4 border-ink align-baseline">
          <th scope="row" className="py-3 pr-4 text-left text-lg font-bold">
            Total
            {taxMode === "inclusive" && (
              <span className="block text-sm font-normal">
                includes {taxLabel(shown)}, {formatMoney(shown.taxMinor, currency)}
              </span>
            )}
          </th>
          <td className="figures py-3 text-right text-3xl">{formatMoney(shown.totalMinor, currency)}</td>
        </tr>
      </tfoot>
    </table>
  );
}

/** Everything a client needs to decide, and nothing about cost, markup or other jobs. Used on both phones. */
export function ClientView({
  shown,
  photos,
  jobTotalMinor,
  decided,
  children,
}: {
  shown: Shown;
  photos: React.ReactNode;
  /** The job's price now, before this answer. */
  jobTotalMinor: number;
  /** Given once there is an answer: then this is a copy to keep, not a request. */
  decided?: { heading: string; approved: boolean; jobTotalMinor: number };
  children?: React.ReactNode;
}) {
  const { businessName, businessPhone, jobName, currency, cancels, replaces, addedDays, totalMinor } = shown;
  const change = totalMinor - (replaces?.totalMinor ?? 0);
  return (
    <article>
      <header className="mb-5 border-b-4 border-ink pb-4">
        <p className="sign text-xl break-words">{businessName}</p>
        {businessPhone && (
          <a className="inline-flex min-h-12 items-center" href={`tel:${businessPhone.replace(/[^+\d]/g, "")}`}>
            {businessPhone}
          </a>
        )}
      </header>
      <h1 className="text-3xl">{decided?.heading ?? (cancels ? "Please agree to cancel an extra" : "Extra work for your approval")}</h1>
      <p className="mt-1">
        {jobName}
        {shown.extraNumber !== null && `, extra ${shown.extraNumber}`}
        {shown.versionNumber > 1 && `, version ${shown.versionNumber}`}
      </p>
      {photos}
      <h2 className="mt-6 text-xl break-words [overflow-wrap:anywhere] whitespace-pre-line">{shown.description}</h2>
      {!cancels && <p className="mt-1">{WHY[shown.reason]}</p>}
      {replaces && (
        <p className="mt-4 border-l-8 border-tape bg-white px-4 py-3">
          <strong className="block">
            This replaces version {replaces.number}, which you approved at {formatMoney(replaces.totalMinor, currency)}.
          </strong>
          {!cancels && changesFrom(replaces, shown)}
        </p>
      )}
      <div className="mt-5">{!cancels && <PriceTable shown={shown} />}</div>
      <dl className="mt-4 grid grid-cols-[1fr_auto] gap-x-4 gap-y-2">
        <dt>Added days</dt>
        <dd className="text-right font-bold">{addedDays ? `${daysText(addedDays)}${addedDays < 0 ? " fewer" : ""}` : "None"}</dd>
        {!decided && (
          <>
            <dt>Your job total now</dt>
            <dd className="figures text-right text-lg">{formatMoney(jobTotalMinor, currency)}</dd>
          </>
        )}
        {(!decided || decided.approved) && (
          <>
            <dt>{cancels ? "Your job total without it" : "Your job total with this"}</dt>
            <dd className="figures text-right text-lg">{formatMoney(decided ? decided.jobTotalMinor : jobTotalMinor + change, currency)}</dd>
          </>
        )}
      </dl>
      {!decided && change < 0 && <p className="mt-3 font-bold">Reduces your total by {formatMoney(-change, currency)}.</p>}
      {children}
    </article>
  );
}
