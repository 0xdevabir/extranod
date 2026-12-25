"use client";

import Link from "next/link";
import { BackIcon, PlusIcon } from "@/components/icons";
import { callApi } from "@/lib/api-client";
import { chooseJob, useApp } from "@/lib/offline/store";
import { rememberJob } from "@/lib/who";
import type { JobView } from "@/server/jobs";

/** Switches the current job, or picks the job for one extra when `extraId` is set. */
export function JobsView({ current, extraId }: { current: JobView | null; extraId: string | null }) {
  const { boot } = useApp();
  async function pick(job: JobView) {
    if (extraId) await chooseJob(extraId, job.id);
    else {
      rememberJob(job.id);
      callApi(`/api/jobs/${job.id}`, { method: "PATCH", body: { used: true } }).catch(() => {});
    }
    window.history.back();
  }
  return (
    <>
      <button className="-ml-2 inline-flex min-h-14 items-center gap-1 pr-3 font-bold text-chalk underline" onClick={() => window.history.back()}>
        <BackIcon /> Back
      </button>
      <h1 className="mt-1 mb-4 text-3xl">{extraId ? "Which job is this for?" : "Which job are you on?"}</h1>
      <ul className="grid gap-2">
        {boot?.jobs.map((job) => (
          <li key={job.id}>
            <button
              className="btn min-h-16 w-full justify-between text-left"
              aria-current={job.id === current?.id ? "true" : undefined}
              onClick={() => void pick(job)}
            >
              <span className="min-w-0">
                <span className="block break-words">{job.name}</span>
                {job.clientName && <span className="block font-text text-base font-normal">{job.clientName}</span>}
              </span>
              {job.id === current?.id && <span className="shrink-0 rounded-sm bg-tape px-2 py-0.5 text-lg">Now</span>}
            </button>
          </li>
        ))}
      </ul>
      {!boot?.jobs.length && <p>No jobs on this phone. Add one when you have signal, then choose it here.</p>}
      <Link href="/app/jobs/new" className="btn mt-4 w-full">
        <PlusIcon /> Add a job
      </Link>
      {!extraId && (
        <Link href="/app/jobs" className="btn btn-quiet mt-1 w-full">
          All jobs and totals
        </Link>
      )}
    </>
  );
}
