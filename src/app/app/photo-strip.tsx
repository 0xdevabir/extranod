"use client";

import { DemoTag } from "@/components/demo-strip";
import { CameraIcon, CloseIcon, ImageIcon } from "@/components/icons";
import { PhotoInput } from "@/components/photo-input";
import { MAX_PHOTOS } from "@/lib/draft";
import type { LocalDraft } from "@/lib/offline/db";
import { addPhotos, removePhoto, useApp } from "@/lib/offline/store";
import { usePhotoUrl } from "@/lib/offline/use-photo";

function Photo({ id, index, isDemo, onRemove }: { id: string; index: number; isDemo: boolean; onRemove: () => void }) {
  const url = usePhotoUrl(id);
  return (
    <li className="relative size-28 shrink-0 snap-start overflow-hidden rounded border border-kerb bg-white">
      {url && <img src={url} alt={`Photo ${index + 1}`} className="size-full object-cover" />}
      {isDemo && <DemoTag>Demo photo</DemoTag>}
      <button
        aria-label={`Remove photo ${index + 1}`}
        className="absolute top-0 right-0 grid size-14 place-items-start justify-items-end p-1.5"
        onClick={onRemove}
      >
        <span className="grid size-8 place-items-center rounded-sm bg-ink text-white">
          <CloseIcon size={20} />
        </span>
      </button>
    </li>
  );
}

export function PhotoStrip({ draft }: { draft: LocalDraft }) {
  const { photoIds } = draft.content;
  const isDemo = !!useApp().boot?.business.isDemo;
  const add = (files: File[]) => void addPhotos(draft.id, draft.jobId, files);
  const tile = "grid size-28 shrink-0 place-content-center justify-items-center gap-1 rounded border-2 border-slab bg-white px-1 text-center text-sm leading-tight font-bold";
  return (
    <div>
      <ul className="relative -mx-5 flex snap-x gap-2 overflow-x-auto scroll-px-5 px-5 pb-1">
        {photoIds.map((id, index) => (
          <Photo key={id} id={id} index={index} isDemo={isDemo} onRemove={() => void removePhoto(draft.id, id)} />
        ))}
        {photoIds.length < MAX_PHOTOS && (
          <>
            <li>
              <PhotoInput className={tile} onFiles={add}>
                <CameraIcon /> {photoIds.length ? "Another photo" : "Take a photo"}
              </PhotoInput>
            </li>
            <li>
              <PhotoInput library className={tile} onFiles={add}>
                <ImageIcon /> From library
              </PhotoInput>
            </li>
          </>
        )}
      </ul>
      {!photoIds.length && <p className="mt-2">Photos settle arguments. Add one if you can.</p>}
    </div>
  );
}
