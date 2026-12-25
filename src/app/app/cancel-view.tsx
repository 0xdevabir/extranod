"use client";

import Link from "next/link";
import { BackIcon } from "@/components/icons";
import { formatMoney } from "@/lib/money";
import type { LocalDraft } from "@/lib/offline/db";
import { discardDraft, useApp } from "@/lib/offline/store";
import { go } from "@/lib/use-view";
import type { JobView } from "@/server/jobs";
import { SendBar } from "./send-bar";

/** Asks the client to take a signed extra off the job again. */
export function CancelView({ draft, job }: { draft: LocalDraft; job: JobView | null }) {
  const known = useApp().boot?.extras.find((extra) => extra.id === draft.id);
  const client = job?.clientName || "The client";
  const approved = known?.approved;
  const off = approved && draft.content.money ? formatMoney(approved.totalMinor, draft.content.money.currency) : "";
  return (
    <div className="pb-48">
      <button className="-ml-2 inline-flex min-h-14 items-center gap-1 pr-3 font-bold text-chalk underline" onClick={() => go("home")}>
        <BackIcon /> Extras
      </button>
      <h1 className="mt-2 text-3xl">Cancel this extra</h1>
      <p className="mt-1">
        {job?.name}
        {known && `, extra ${known.number}`}
      </p>
      <p className="mt-5 text-xl [overflow-wrap:anywhere]">{draft.content.description.replace(/^Cancelled: /, "")}</p>
      <p className="mt-3">
        {client} signed for {off}. Cancelling needs {job?.clientName ? "their" : "a"} signature too, so that you both agree it is off the job. Until then the extra stays approved.
      </p>
      <Link className="mt-2 inline-flex min-h-12 items-center" href={`/app/extras/${draft.id}`}>
        See its history
      </Link>
      <button className="btn btn-quiet mt-4 w-full" onClick={() => void discardDraft(draft.id).then(() => go("home", null, { replace: true }))}>
        Keep the extra
      </button>
      <SendBar draft={draft} job={job}>
        <span>Comes off the job</span>
        <span className="figures text-3xl">{off}</span>
      </SendBar>
    </div>
  );
}
