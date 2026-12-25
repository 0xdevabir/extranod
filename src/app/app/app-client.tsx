"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronIcon } from "@/components/icons";
import { JobForm } from "@/components/job-form";
import { Notice } from "@/components/notice";
import { ApiError, callApi } from "@/lib/api-client";
import { currentJob, rememberJob, rememberUser } from "@/lib/who";
import type { Bootstrap } from "@/server/bootstrap";

export function AppClient() {
  const [data, setData] = useState<Bootstrap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    callApi<Bootstrap>("/api/bootstrap").then(
      (fresh) => {
        rememberUser(fresh.userId);
        setData(fresh);
      },
      (e) => (e instanceof ApiError && e.status === 401 ? window.location.assign("/login") : setError(e.message)),
    );
  }, [reload]);

  if (error) return <Notice alert>{error}</Notice>;
  if (!data) return <p aria-live="polite">Opening your jobs</p>;
  const job = currentJob(data.jobs);
  if (!job) {
    return (
      <>
        <h1 className="mb-2 text-3xl">Add the job you are on</h1>
        <p className="mb-6">Extras are added to its price as clients sign.</p>
        <JobForm currency={data.business.currency} submitLabel="Add job" onSaved={() => setReload((n) => n + 1)} />
      </>
    );
  }
  return (
    <>
      <button className="btn w-full justify-between text-left" aria-expanded={choosing} onClick={() => setChoosing(!choosing)}>
        {job.name} <ChevronIcon />
      </button>
      {choosing && (
        <ul className="mt-2 grid gap-2">
          {data.jobs.map((other) => (
            <li key={other.id}>
              <button
                className="btn w-full"
                onClick={() => {
                  rememberJob(other.id);
                  setChoosing(false);
                  callApi(`/api/jobs/${other.id}`, { method: "PATCH", body: { used: true } }).catch(() => {});
                }}
              >
                {other.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-6">
        <Link href="/app/jobs">All jobs</Link> <Link href="/app/settings">Settings</Link>
      </p>
    </>
  );
}
