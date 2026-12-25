import type { Metadata } from "next";
import { JobForm } from "@/components/job-form";
import { PageHead } from "@/components/page-head";
import { requireSession } from "@/server/auth";

export const metadata: Metadata = { title: "New job" };

export default async function NewJobPage() {
  const { business } = await requireSession("/app/jobs/new");
  return (
    <main className="mx-auto max-w-md px-5 pt-3 pb-16">
      <PageHead back="/app" backLabel="Extras" title="New job" />
      <JobForm currency={business.currency} submitLabel="Add job" />
    </main>
  );
}
