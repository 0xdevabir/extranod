import type { Metadata } from "next";
import Link from "next/link";
import { PageHead } from "@/components/page-head";
import { formatMoney } from "@/lib/money";
import { requireSession } from "@/server/auth";
import { listJobs, type Job } from "@/server/jobs";

export const metadata: Metadata = { title: "Jobs" };

function JobList({ jobs }: { jobs: Job[] }) {
  return (
    <ul className="grid gap-2">
      {jobs.map((job) => (
        <li key={job.id}>
          <Link href={`/app/jobs/${job.id}`} className="panel flex min-h-16 items-center justify-between gap-4 px-4 py-3 text-ink no-underline hover:border-ink">
            <span className="min-w-0">
              <span className="block font-bold break-words">{job.name}</span>
              {job.clientName && <span className="block text-sm">{job.clientName}</span>}
            </span>
            <span className="figures text-lg">{formatMoney(job.originalMinor, job.currency)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default async function JobsPage() {
  const { businessId } = await requireSession("/app/jobs");
  const all = listJobs(businessId, { archived: true });
  const active = all.filter((job) => !job.archivedAt);
  const archived = all.filter((job) => job.archivedAt);
  return (
    <main className="mx-auto max-w-xl px-5 pt-3 pb-16">
      <PageHead back="/app" backLabel="Extras" title="Jobs">
        <p className="mt-1">Prices shown are what each client agreed at the start.</p>
      </PageHead>
      {active.length ? <JobList jobs={active} /> : <p>No active jobs.</p>}
      <Link href="/app/jobs/new" className="btn btn-main mt-5 w-full">
        Add a job
      </Link>
      {archived.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 text-xl">Archived</h2>
          <JobList jobs={archived} />
        </section>
      )}
    </main>
  );
}
