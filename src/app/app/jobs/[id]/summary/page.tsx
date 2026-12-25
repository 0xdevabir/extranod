import type { Metadata } from "next";
import { cache } from "react";
import { Fact, Sheet, SheetHead } from "@/components/docket";
import { LocalTime } from "@/components/local-time";
import { PageHead } from "@/components/page-head";
import { PrintButton } from "@/components/print-button";
import { daysText } from "@/lib/draft";
import { dateText } from "@/lib/ledger";
import { formatMoney } from "@/lib/money";
import { requireSession } from "@/server/auth";
import { orNotFound } from "@/server/page";
import { jobSummary, type JobSummary } from "@/server/summary";

type Props = { params: Promise<{ id: string }> };
type Row = JobSummary["extras"][number];

const open = cache(async (id: string) => {
  const { businessId, business } = await requireSession(`/app/jobs/${id}/summary`);
  return { business, ...orNotFound(() => jobSummary(businessId, id)) };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { job } = await open((await params).id);
  return { title: { absolute: `${job.name}, summary of extras` } };
}

const Answer = ({ word, answer }: { word: string; answer: { by: string; at: string } | null }) =>
  answer && (
    <>
      {word} by {answer.by} on <LocalTime at={answer.at} dateOnly />
    </>
  );

function OpenState({ open }: { open: NonNullable<Row["open"]> }) {
  const state =
    open.status === "sent" ? "Waiting for an answer" : open.status === "declined" ? <Answer word="Declined" answer={open.answer} /> : "Not sent yet";
  return (
    <>
      {open.startedBy !== null && <strong>Started at own risk, not approved. </strong>}
      {state}
    </>
  );
}

const days = (n: number) => (n ? `${daysText(n)} ${n > 0 ? "added" : "saved"}` : null);

function Rows({ rows, money, signed }: { rows: Row[]; money: (minor: number) => string; signed: boolean }) {
  return (
    <ul className="border-t-2 border-ink">
      {rows.map((row) => {
        const shown = signed ? row.signed! : row.open!;
        return (
          <li key={row.id} className="flex break-inside-avoid flex-wrap items-baseline gap-x-4 border-b border-kerb py-2">
            <div className="min-w-0 flex-[1_1_11rem] [overflow-wrap:anywhere]">
              <h3 className="text-base">
                Extra {row.number}. {row.title}
              </h3>
              <p className="text-sm">
                {signed ? <Answer word={row.signed!.cancels ? "Cancelled, signed" : "Signed"} answer={row.signed!.answer} /> : <OpenState open={row.open!} />}
                {shown.number > 1 && `, version ${shown.number}`}
                {days(shown.addedDays) && `, ${days(shown.addedDays)}`}
              </p>
              {signed && row.open && (
                <p className="text-sm">
                  {row.open.cancels ? "A request to cancel it: " : `A change to ${money(row.open.totalMinor)}, not in the total: `}
                  <OpenState open={row.open} />
                </p>
              )}
            </div>
            <p className="figures ml-auto text-lg">{money(shown.totalMinor)}</p>
          </li>
        );
      })}
    </ul>
  );
}

export default async function SummaryPage({ params }: Props) {
  const { id } = await params;
  const { business, job, totals, extras, drafts } = await open(id);
  const money = (minor: number) => formatMoney(minor, job.currency);
  const signed = extras.filter((row) => row.signed);
  const others = extras.filter((row) => !row.signed);
  return (
    <main className="mx-auto max-w-3xl px-5 pt-3 pb-16 print:max-w-none print:p-0">
      <PageHead back={`/app/jobs/${id}`} backLabel="Back to the job" title="End-of-job summary">
        {drafts > 0 && (
          <p className="mt-2">
            {drafts === 1 ? "One draft is" : `${drafts} drafts are`} left out, because the client hasn&apos;t been shown {drafts === 1 ? "it" : "them"}.
          </p>
        )}
      </PageHead>
      <Sheet>
        <SheetHead business={business.name} phone={business.phone} title="Summary of extra work" demo={business.isDemo} />
        <dl>
          <Fact label="Job">{job.name}</Fact>
          {job.clientName && <Fact label="Client">{job.clientName}</Fact>}
          {job.address && <Fact label="Address">{job.address}</Fact>}
          <Fact label="As it stood on">
            <LocalTime at={new Date().toISOString()} dateOnly />
          </Fact>
        </dl>
        <h2 className="mt-5 mb-1 text-lg">Signed, in the job total</h2>
        {signed.length ? <Rows rows={signed} money={money} signed /> : <p>None.</p>}
        {others.length > 0 && (
          <>
            <h2 className="mt-5 mb-1 text-lg">Not signed, not in the job total</h2>
            <Rows rows={others} money={money} signed={false} />
          </>
        )}
        <dl className="mt-5 break-inside-avoid border-t-4 border-ink">
          {(
            [
              ["Original price", money(totals.originalMinor)],
              ["Signed extras", money(totals.approvedExtrasMinor)],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="flex items-baseline justify-between gap-4 border-b border-kerb py-1.5">
              <dt>{label}</dt>
              <dd className="figures text-lg">{value}</dd>
            </div>
          ))}
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 border-b-4 border-ink py-2">
            <dt className="sign text-lg">Job total</dt>
            <dd className="figures text-2xl">{money(totals.newTotalMinor)}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 py-1.5">
            <dt>{totals.daysAdded < 0 ? "Days saved" : "Days added"}</dt>
            <dd className="font-bold">
              {totals.daysAdded ? daysText(totals.daysAdded) : "None"}
              {job.plannedFinish && totals.newFinish && `, finish ${dateText(totals.newFinish)}`}
            </dd>
          </div>
          {totals.billedMinor !== 0 && (
            <div className="flex items-baseline justify-between gap-4 border-t border-kerb py-1.5">
              <dt>Extras billed so far</dt>
              <dd className="font-bold">{money(totals.billedMinor)}</dd>
            </div>
          )}
        </dl>
        <p className="mt-3 text-sm">Each signed or declined extra has its own record with the photos, the signature and a fingerprint.</p>
      </Sheet>
      <div className="mt-8 print:hidden">
        <PrintButton main />
      </div>
    </main>
  );
}
