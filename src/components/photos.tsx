"use client";

import { useRef, useState } from "react";
import { CloseIcon } from "./icons";

/** Photos big enough to judge, and a tap for the whole screen. */
export function Photos({ urls }: { urls: (string | null)[] }) {
  const box = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(0);
  if (!urls.length) return null;
  return (
    <>
      <ul className={`mt-5 grid gap-2 ${urls.length > 1 ? "grid-cols-2" : ""}`}>
        {urls.map((url, i) => (
          <li key={i} className={i === 0 && urls.length % 2 ? "col-span-full" : ""}>
            <button
              className="block w-full overflow-hidden rounded-sm border border-kerb bg-white"
              onClick={() => {
                setOpen(i);
                box.current?.showModal();
              }}
            >
              {url ? (
                <img src={url} alt={`Photo ${i + 1} of ${urls.length}, tap to enlarge`} className="aspect-[4/3] w-full object-cover" />
              ) : (
                <span className="block aspect-[4/3]" />
              )}
            </button>
          </li>
        ))}
      </ul>
      <dialog ref={box} className="m-0 h-dvh max-h-none w-dvw max-w-none bg-ink p-0" aria-label={`Photo ${open + 1}`} onClick={() => box.current?.close()}>
        {urls[open] && <img src={urls[open]!} alt={`Photo ${open + 1} of ${urls.length}`} className="size-full object-contain" />}
        <button className="absolute top-3 right-3 grid size-14 place-items-center rounded bg-white" aria-label="Close photo">
          <CloseIcon />
        </button>
      </dialog>
    </>
  );
}
