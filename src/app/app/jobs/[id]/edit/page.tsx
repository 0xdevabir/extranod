import type { Metadata } from "next";
import { ArchiveJob } from "@/components/archive-job";
import { JobForm } from "@/components/job-form";
import { PageHead } from "@/components/page-head";
import { requireSession } from "@/server/auth";
import { getDb } from "@/server/db";
import { getJob, hasSignedExtra, jobView } from "@/server/jobs";
import { orNotFound } from "@/server/page";

export const metadata: Metadata = { title: "Edit job" };

export default async function EditJobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { businessId } = await requireSession(`/app/jobs/${id}/edit`);
  const job = orNotFound(() => getJob(businessId, id));
  return (
    <main className="mx-auto max-w-md px-5 pt-3 pb-16">
      <PageHead back={`/app/jobs/${id}`} backLabel="Job" title="Edit job" />
      <JobForm job={jobView(job)} currency={job.currency} priceLocked={hasSignedExtra(getDb(), id)} submitLabel="Save job" />
      <section className="mt-10 border-t border-kerb pt-6">
        <h2 className="mb-1 text-xl">{job.archivedAt ? "Archived" : "Finished with it?"}</h2>
        <p className="mb-4">{job.archivedAt ? "Hidden from the job switcher. Records are kept." : "Archiving hides the job from the switcher. Every record is kept."}</p>
        <ArchiveJob id={id} archived={!!job.archivedAt} />
      </section>
    </main>
  );
}
