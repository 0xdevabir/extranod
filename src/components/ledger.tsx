import { daysText } from "@/lib/draft";
import { dateText, type JobTotals } from "@/lib/ledger";
import { formatMoney } from "@/lib/money";

function Line({ label, note, children }: { label: string; note?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-t border-kerb py-2.5">
      <dt>
        {label}
        {note && <span className="block text-sm">{note}</span>}
      </dt>
      <dd className="figures text-right text-lg">{children}</dd>
    </div>
  );
}

/** What the job comes to. Only signed extras count towards the total; the rest is listed below it, apart. */
export function Ledger({ totals, currency, plannedFinish }: { totals: JobTotals; currency: string; plannedFinish: string | null }) {
  const money = (minor: number) => formatMoney(minor, currency);
  const { daysAdded, newFinish } = totals;
  return (
    <div>
      <dl>
        <Line label="Original price">{money(totals.originalMinor)}</Line>
        <Line label="Approved extras">{money(totals.approvedExtrasMinor)}</Line>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 border-y-4 border-ink py-3">
          <dt className="sign text-xl">New job total</dt>
          <dd className="figures text-3xl">{money(totals.newTotalMinor)}</dd>
        </div>
      </dl>
      <div className="mt-6 grid gap-x-10 gap-y-6 sm:grid-cols-2">
        <section>
          <h3 className="mb-2 text-lg">Not in the total</h3>
          <dl>
            <Line label="Waiting for an answer">{money(totals.waitingMinor)}</Line>
            <Line label="Started at own risk">{money(totals.atRiskMinor)}</Line>
          </dl>
        </section>
        <section>
          <h3 className="mb-2 text-lg">Billing the extras</h3>
          <dl>
            <Line label="Billed">{money(totals.billedMinor)}</Line>
            <Line label="Not billed yet">{money(totals.unbilledMinor)}</Line>
          </dl>
        </section>
        <section className="sm:col-span-2">
          <h3 className="mb-2 text-lg">Time</h3>
          <dl>
            <Line label={daysAdded < 0 ? "Days saved" : "Days added"}>{daysAdded ? daysText(daysAdded) : "None"}</Line>
            {plannedFinish && newFinish && (
              <Line label="New finish date" note={daysAdded ? `It was ${dateText(plannedFinish)}` : undefined}>
                {dateText(newFinish)}
              </Line>
            )}
          </dl>
        </section>
      </div>
    </div>
  );
}
