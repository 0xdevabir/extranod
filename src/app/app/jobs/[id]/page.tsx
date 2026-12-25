import type { Metadata } from "next";
import Link from "next/link";
import { PageHead } from "@/components/page-head";
import { formatMoney } from "@/lib/money";
import { requireSession } from "@/server/auth";
import { getJob } from "@/server/jobs";
import { orNotFound } from "@/server/page";

export const metadata: Metadata = { title: "Job" };

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { businessId } = await requireSession(`/app/jobs/${id}`);
  const job = orNotFound(() => getJob(businessId, id));
  return (
    <main className="mx-auto max-w-2xl px-5 pt-3 pb-16">
      <PageHead back="/app/jobs" backLabel="Jobs" title={job.name}>
        {(job.clientName || job.address) && <p className="mt-1">{[job.clientName, job.address].filter(Boolean).join(", ")}</p>}
      </PageHead>
      <p className="panel flex items-baseline justify-between px-4 py-4">
        Original price <span className="figures text-xl">{formatMoney(job.originalMinor, job.currency)}</span>
      </p>
      <Link href={`/app/jobs/${id}/edit`} className="btn mt-4">
        Edit job
      </Link>
    </main>
  );
}
