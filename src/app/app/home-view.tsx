"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { CameraIcon, ChevronIcon } from "@/components/icons";
import { Logo } from "@/components/logo";
import { InstallHint } from "@/components/install-hint";
import { Notice } from "@/components/notice";
import { PhotoInput } from "@/components/photo-input";
import { newId } from "@/lib/id";
import { formatMoney } from "@/lib/money";
import { mergeExtras, totalsOf } from "@/lib/offline/merge";
import { addPhotos, discardDraft, refresh, startDraft, useApp } from "@/lib/offline/store";
import { go } from "@/lib/use-view";
import type { JobView } from "@/server/jobs";
import { ExtraRow } from "./extra-row";
import { NeedsYou } from "./needs-you";
import { SyncStatus } from "./sync-status";

export function HomeView({ job }: { job: JobView | null }) {
  const app = useApp();
  const { boot, lostPhoto } = app;
  const nextId = useRef<string | null>(null);
  const jobId = job?.id ?? null;
  const rows = mergeExtras(app);
  const shown = rows.filter((row) => row.jobId === jobId || row.jobId === null);

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 30_000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="pb-32">
      <header className="mb-4 flex items-center justify-between">
        <Logo />
        <Link href="/app/settings" className="-mr-2 inline-flex min-h-14 items-center px-2 font-bold">
          Settings
        </Link>
      </header>

      <SyncStatus />
      <NeedsYou rows={rows} jobs={boot?.jobs ?? []} />
      <button className="btn w-full justify-between text-left" onClick={() => go("jobs")}>
        <span className="min-w-0 truncate text-xl">{job ? job.name : "Choose job later"}</span>
        <ChevronIcon />
      </button>
      {job && (
        <Link href={`/app/jobs/${job.id}`} className="mt-1 flex min-h-14 flex-wrap items-center justify-between gap-x-4 px-1">
          New job total
          <span className="figures text-xl">{formatMoney(totalsOf(job, rows).newTotalMinor, job.currency)}</span>
        </Link>
      )}
      {!job && <p className="mt-2">{boot ? "No jobs on this phone yet." : "Your jobs haven't loaded on this phone yet."} You can photograph the extra now and choose its job later.</p>}

      {lostPhoto && (
        <div className="mt-4">
          <Notice alert>Your phone closed ExtraNod while the camera was open, so that photo didn&apos;t arrive. Take it again.</Notice>
        </div>
      )}

      <h1 className="mt-7 mb-3 text-xl">Extras on this job</h1>
      {shown.length ? (
        <ul className="grid gap-3">
          {shown.map((row) => (
            <ExtraRow key={row.id} row={row} clientName={job?.clientName ?? null} isDemo={!!boot?.business.isDemo} />
          ))}
        </ul>
      ) : (
        <p>None yet. When the client asks for something that wasn&apos;t in the price, photograph it before you start.</p>
      )}

      <InstallHint />

      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-kerb bg-concrete px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto max-w-[25.5rem]">
          <PhotoInput
            className="btn btn-main min-h-[72px] w-full text-2xl"
            onOpen={() => {
              nextId.current = newId();
              void startDraft(nextId.current, jobId, true);
            }}
            onCancel={() => {
              if (nextId.current) void discardDraft(nextId.current);
              nextId.current = null;
            }}
            onFiles={(files) => {
              const id = nextId.current ?? newId();
              nextId.current = null;
              void addPhotos(id, jobId, files).catch(() => {});
              go("price", id);
            }}
          >
            <CameraIcon size={30} /> Photograph extra
          </PhotoInput>
          <button
            className="btn btn-quiet w-full"
            onClick={() => {
              const id = newId();
              void startDraft(id, jobId, false).then(() => go("price", id));
            }}
          >
            Add without a photo
          </button>
        </div>
      </div>
    </div>
  );
}
