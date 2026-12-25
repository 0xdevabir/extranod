import type { Metadata } from "next";
import Link from "next/link";
import { GatePlate } from "@/components/gate-plate";
import { DemoTag } from "@/components/demo-strip";
import { CameraIcon } from "@/components/icons";
import { Ledger } from "@/components/ledger";
import { Notice } from "@/components/notice";
import { PageHead } from "@/components/page-head";
import { gateFor, versionText } from "@/lib/gate";
import { billingNote } from "@/lib/ledger";
import { formatMoney } from "@/lib/money";
import type { ExtraView } from "@/server/extras";
import { jobPage } from "@/server/job-page";
import { orNotFound, requireSession } from "@/server/page";

export const metadata: Metadata = { title: "Job" };

function ExtraLine({ extra, currency, clientName, isDemo }: { extra: ExtraView; currency: string; clientName: string | null; isDemo: boolean }) {
  const { latest, approved, billedMinor, ownRisk } = extra;
  // While a change waits, the line stays with the version that was signed. The plate names the new price.
  const shown = approved ?? { ...latest, photoId: latest.content.photoIds[0] };
  const billing = approved && billingNote(approved.totalMinor, billedMinor, currency);
  return (
    <li className="panel overflow-hidden">
      <Link className="flex items-center gap-3 p-2 pr-4 text-ink no-underline hover:underline" href={`/app/extras/${extra.id}`}>
        <span className="relative grid size-16 shrink-0 place-items-center overflow-hidden rounded-sm bg-concrete">
          {shown.photoId ? <img src={`/api/photos/${shown.photoId}?size=thumb`} alt="" loading="lazy" className="size-full object-cover" /> : <CameraIcon className="text-slab" />}
          {shown.photoId && isDemo && <DemoTag />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 leading-tight font-bold [overflow-wrap:anywhere]">{shown.title || "Not described yet"}</span>
          <span className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="text-sm">
              Extra {extra.number}
              {versionText(latest, approved)}
            </span>
            <span className="figures text-lg">{formatMoney(shown.totalMinor, currency)}</span>
          </span>
        </span>
      </Link>
      <div className="p-2 pt-0">
        <GatePlate small gate={gateFor({ latest, approved, ownRisk, clientName })} />
        {billing && <p className="px-3 pt-2 pb-1">{billing}</p>}
      </div>
    </li>
  );
}

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { businessId, business } = await requireSession(`/app/jobs/${id}`);
  const { job, extras, totals } = orNotFound(() => jobPage(businessId, id));
  return (
    <main className="mx-auto max-w-2xl px-5 pt-3 pb-16">
      <PageHead back="/app/jobs" backLabel="Jobs" title={job.name}>
        {(job.clientName || job.address) && <p className="mt-1">{[job.clientName, job.address].filter(Boolean).join(", ")}</p>}
      </PageHead>
      <div className="grid gap-8">
        {job.archivedAt && <Notice info>This job is archived. Its records are kept, and it can be brought back under Edit job.</Notice>}
        <Ledger totals={totals} currency={job.currency} plannedFinish={job.plannedFinish} />
        <section>
          <h2 className="mb-3 text-xl">Extras</h2>
          {extras.length ? (
            <ul className="grid gap-3">
              {extras.map((extra) => (
                <ExtraLine key={extra.id} extra={extra} currency={job.currency} clientName={job.clientName} isDemo={business.isDemo} />
              ))}
            </ul>
          ) : (
            <p>No extras yet. Photograph one and it shows here with its price.</p>
          )}
          <p className="mt-3 text-sm">Anything that is still only on a phone counts here once that phone has saved it.</p>
        </section>
        <div className="grid gap-2 sm:grid-cols-2">
          <Link href={`/app/jobs/${id}/summary`} className="btn">
            End-of-job summary
          </Link>
          <Link href={`/app/jobs/${id}/edit`} className="btn">
            Edit job
          </Link>
        </div>
      </div>
    </main>
  );
}
