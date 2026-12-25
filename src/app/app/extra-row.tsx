"use client";

import Link from "next/link";
import { CameraIcon } from "@/components/icons";
import { GatePlate } from "@/components/gate-plate";
import { gateFor } from "@/lib/gate";
import { linkNote } from "@/lib/link-note";
import { formatMoney } from "@/lib/money";
import type { Row } from "@/lib/offline/merge";
import { usePhotoUrl } from "@/lib/offline/use-photo";
import { go } from "@/lib/use-view";

function Thumb({ photoId }: { photoId: string }) {
  const url = usePhotoUrl(photoId);
  return url ? <img src={url} alt="" className="size-full object-cover" /> : null;
}

export function ExtraRow({ row, clientName }: { row: Row; clientName: string | null }) {
  const { content, latest, number, jobId } = row;
  const photo = content.photoIds[0];
  const gate = gateFor({ latest, approvedNumber: row.approved?.number ?? null, ownRisk: row.ownRisk, clientName });
  const about = !jobId
    ? "Choose its job"
    : `${number ? `Extra ${number}` : "New extra"}${latest.number > 1 ? `, version ${latest.number}` : ""}${row.onlyHere ? ", on this phone only" : ""}`;
  const body = (
    <>
      <span className="flex items-center gap-3 p-2 pr-4">
        <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-sm bg-concrete">
          {photo ? <Thumb photoId={photo} /> : <CameraIcon className="text-slab" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 leading-tight font-bold [overflow-wrap:anywhere]">{row.title || "Not described yet"}</span>
          <span className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="text-sm">{about}</span>
            {content.money && content.lines.length > 0 && <span className="figures text-lg">{formatMoney(row.totalMinor, content.money.currency)}</span>}
          </span>
        </span>
      </span>
    </>
  );
  const detail = row.unsavedAnswer
    ? "Signed on this phone, not saved yet. Keep this phone and don't clear the browser."
    : latest.status === "sent"
      ? `${gate.detail} ${linkNote(row.link, row.openQuestions)}`
      : gate.detail;
  return (
    <li className="panel overflow-hidden">
      {latest.status === "draft" ? (
        <button className="block w-full text-left hover:underline" onClick={() => go("price", row.id)}>
          {body}
        </button>
      ) : row.unsavedAnswer ? (
        <div>{body}</div>
      ) : (
        <Link className="block text-ink no-underline hover:underline" href={`/app/extras/${row.id}`}>
          {body}
        </Link>
      )}
      <div className="p-2 pt-0">
        <GatePlate small gate={{ ...gate, detail }} />
      </div>
    </li>
  );
}
