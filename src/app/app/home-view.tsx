"use client";

import Link from "next/link";
import { useRef } from "react";
import { CameraIcon, ChevronIcon } from "@/components/icons";
import { Logo } from "@/components/logo";
import { InstallHint } from "@/components/install-hint";
import { Notice } from "@/components/notice";
import { PhotoInput } from "@/components/photo-input";
import { titleOf } from "@/lib/draft";
import { newId } from "@/lib/id";
import type { LocalDraft } from "@/lib/offline/db";
import { addPhotos, discardDraft, startDraft, useApp } from "@/lib/offline/store";
import { usePhotoUrl } from "@/lib/offline/use-photo";
import { go } from "@/lib/use-view";
import type { DraftContent } from "@/lib/draft";
import type { JobView } from "@/server/jobs";
import { SyncStatus } from "./sync-status";

function Thumb({ photoId }: { photoId: string }) {
  const url = usePhotoUrl(photoId);
  return url ? <img src={url} alt="" className="size-full object-cover" /> : null;
}

type Row = { id: string; content: DraftContent; jobName: string | null; number: number | null; onlyHere: boolean };

function DraftCard({ id, content, jobName, number, onlyHere }: Row) {
  return (
    <li>
      <button className="panel flex w-full items-center gap-3 p-2 pr-4 text-left hover:border-ink" onClick={() => go("price", id)}>
        <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-sm bg-concrete">
          {content.photoIds[0] ? <Thumb photoId={content.photoIds[0]} /> : <CameraIcon className="text-slab" />}
        </span>
        <span className="min-w-0">
          <span className="block font-bold break-words">{titleOf(content) || "Not described yet"}</span>
          <span className="block text-sm">
            {!jobName ? "Choose its job" : `Draft${number ? ` of extra ${number}` : ""}`}
            {onlyHere && ", on this phone only"}
          </span>
        </span>
      </button>
    </li>
  );
}

export function HomeView({ job }: { job: JobView | null }) {
  const { drafts, boot, lostPhoto, removed } = useApp();
  const nextId = useRef<string | null>(null);
  const jobId = job?.id ?? null;
  const onServer = new Map((boot?.extras ?? []).map((extra) => [extra.id, extra]));
  const local: Row[] = drafts
    .filter((d: LocalDraft) => !d.awaitingPhoto && (d.jobId === jobId || d.jobId === null))
    .map((d) => ({
      id: d.id,
      content: d.content,
      jobName: d.jobId && job ? job.name : null,
      number: onServer.get(d.id)?.number ?? null,
      onlyHere: d.syncedRev === 0,
    }));
  const here = new Set([...drafts.map((d) => d.id), ...removed]);
  const others: Row[] = [...onServer.values()]
    .filter((extra) => extra.jobId === jobId && !here.has(extra.id) && extra.latest.status === "draft")
    .map((extra) => ({ id: extra.id, content: extra.latest.content, jobName: job?.name ?? null, number: extra.number, onlyHere: false }));
  const shown = [...local, ...others];

  return (
    <div className="pb-32">
      <header className="mb-4 flex items-center justify-between">
        <Logo />
        <Link href="/app/settings" className="-mr-2 inline-flex min-h-14 items-center px-2 font-bold">
          Settings
        </Link>
      </header>

      <SyncStatus />
      <button className="btn w-full justify-between text-left" onClick={() => go("jobs")}>
        <span className="min-w-0 truncate text-xl">{job ? job.name : "Choose job later"}</span>
        <ChevronIcon />
      </button>
      {!job && <p className="mt-2">{boot ? "No jobs on this phone yet." : "Your jobs haven't loaded on this phone yet."} You can photograph the extra now and choose its job later.</p>}

      {lostPhoto && (
        <div className="mt-4">
          <Notice alert>Your phone closed ExtraNod while the camera was open, so that photo didn&apos;t arrive. Take it again.</Notice>
        </div>
      )}

      <h1 className="mt-7 mb-3 text-xl">Extras on this job</h1>
      {shown.length ? (
        <ul className="grid gap-2">
          {shown.map((row) => (
            <DraftCard key={row.id} {...row} />
          ))}
        </ul>
      ) : (
        <p>None yet. When the client asks for something that wasn&apos;t in the price, photograph it before you start.</p>
      )}

      <InstallHint />

      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-kerb bg-concrete px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto max-w-md">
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
