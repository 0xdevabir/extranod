import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PriceTable } from "@/components/client-view";
import { GatePlate } from "@/components/gate-plate";
import { LocalTime } from "@/components/local-time";
import { Notice } from "@/components/notice";
import { PageHead } from "@/components/page-head";
import { Photos } from "@/components/photos";
import { Refresh } from "@/components/refresh";
import { SignedBlock } from "@/components/signed-block";
import { daysText, type VisibleLine } from "@/lib/draft";
import { gateFor, versionText } from "@/lib/gate";
import { shareText } from "@/lib/link-note";
import { formatMoney } from "@/lib/money";
import { REASONS } from "@/lib/types";
import { isLocalAddress } from "@/server/env";
import { extraPage } from "@/server/extra-page";
import { orNotFound, requireSession } from "@/server/page";
import { Billing, LinkPanel, MarkOpened, QuestionList, RiskForm } from "./actions";

export const metadata: Metadata = { title: "Extra" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ new?: string }> };

export default async function ExtraPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { businessId, business } = await requireSession(`/app/extras/${id}`);
  const { job, view, latest, seen, photoIds, decision, link, questions, records, billedAt, lateAnswer, overlap, history } = orNotFound(() => extraPage(businessId, id));
  if (!seen) redirect(`/app?v=price&x=${id}`);

  const drafting = latest.status === "draft";
  const cancelled = !drafting && latest.cancels && latest.status === "approved";
  const client = job.clientName || "your client";
  const gate = gateFor({ latest, approved: view.approved, ownRisk: view.ownRisk, clientName: job.clientName });
  const about = `, extra ${view.number}${versionText(latest, view.approved)}`;
  // Below the plate the page can show a change nobody signed, so its price has to say so.
  const unsigned = view.approved !== null && view.approved.number !== seen.number;
  return (
    <main className="mx-auto max-w-2xl px-5 pt-3 pb-16">
      <PageHead back="/app" backLabel="Extras" title={(view.approved ?? view.latest).title}>
        <p className="mt-1">
          <Link className="inline-block py-1" href={`/app/jobs/${job.id}`}>
            {job.name}
          </Link>
          {about}
        </p>
      </PageHead>
      {view.unseenAnswer && <MarkOpened id={id} />}
      <Refresh everyMs={30_000} />
      <div className="grid gap-6">
        <GatePlate gate={gate} />
        {drafting && (
          <Link className="btn btn-main" href={`/app?v=price&x=${id}`}>
            Carry on with version {latest.number}
          </Link>
        )}
        {overlap && (
          <Notice info>
            This was signed without signal while the extra was being changed on another phone. What the client signed was kept as its own version. Check
            that nothing from the other phone is missing.
          </Notice>
        )}
        {lateAnswer && <Notice info>A second answer arrived after this one. The first answer stands, and the history below keeps both.</Notice>}
        <QuestionList questions={questions} client={client} />
        {decision && (
          <div className="panel p-4">
            <SignedBlock decision={decision} clientName={job.clientName} />
          </div>
        )}
        {records.length > 0 && (
          <section>
            <h2 className="mb-2 text-xl">{records.length > 1 ? "Records" : "Record"}</h2>
            <p className="mb-3">Everything about one answer on one page, to print, save or check.</p>
            <ul className="grid gap-2">
              {records.map((record) => (
                <li key={record.number}>
                  <Link className="btn w-full justify-between" href={`/app/extras/${id}/record?v=${record.number}`}>
                    <span className="text-left">
                      Version {record.number}, {record.cancels ? (record.decision === "approved" ? "cancelled" : "cancelling declined") : record.decision}
                    </span>
                    {!record.cancels && <span className="figures">{formatMoney(record.totalMinor, job.currency)}</span>}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        {(!drafting || (decision && link)) && <LinkPanel
          versionId={seen.id}
          rev={view.rev}
          link={link}
          decided={!!decision}
          client={client}
          share={{ title: decision ? "Your copy" : "Extra work to approve", text: decision ? `${business.name}: your copy of extra work on ${job.name}.` : shareText(business.name, job.name) }}
          isNew={(await searchParams).new === "1"}
          isLocal={isLocalAddress()}
        />}
        <section>
          <h2 className="text-xl">What {client} {decision || drafting ? "saw" : "sees"}{(drafting || unsigned) && ` in version ${seen.number}`}{unsigned && ", not approved"}</h2>
          <Photos urls={photoIds.map((photoId) => `/api/photos/${photoId}`)} />
          <p className="mt-3">
            {seen.cancels ? "A request to cancel this extra." : `${REASONS[seen.reason]}. ${seen.addedDays ? `${daysText(seen.addedDays)} ${seen.addedDays > 0 ? "added" : "saved"}.` : "No added days."}`}
          </p>
          {!seen.cancels && (
            <div className="mt-2">
              <PriceTable shown={{ ...seen, lines: JSON.parse(seen.linesJson) as VisibleLine[] }} />
            </div>
          )}
        </section>
        {view.approved && <Billing id={id} approvedMinor={view.approved.totalMinor} billedMinor={view.billedMinor} billedAt={billedAt} currency={job.currency} />}
        {!drafting && !cancelled && !job.archivedAt && (
          <section>
            <h2 className="mb-2 text-xl">Change it</h2>
            <p className="mb-3">
              {view.approved
                ? `A change makes a new version. What ${client} signed stays in force until they sign the new one.`
                : latest.status === "sent"
                  ? `A change makes a new version, and the link to this one stops working.`
                  : `Change the price or the work and ask again.`}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <Link className="btn" href={`/app?v=change&x=${id}`}>
                {latest.status === "declined" ? "Change it and ask again" : "Change this extra"}
              </Link>
              {view.approved && !latest.cancels && (
                <Link className="btn btn-quiet" href={`/app?v=cancel&x=${id}`}>
                  Cancel this extra
                </Link>
              )}
            </div>
            {latest.status !== "approved" && !latest.cancels && !view.ownRisk && (
              <div className="mt-2">
                <RiskForm id={id} client={client} />
              </div>
            )}
          </section>
        )}
        <section>
          <h2 className="mb-2 text-xl">History</h2>
          <ol className="grid gap-2">
            {history.map((line) => (
              <li key={line.seq} className="grid gap-x-4 border-t border-kerb pt-2 sm:grid-cols-[12rem_1fr]">
                <span className="text-sm">
                  <LocalTime at={line.at} />
                </span>
                <span className="[overflow-wrap:anywhere]">{line.text}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </main>
  );
}
