"use client";

import { useState, useSyncExternalStore } from "react";
import { LinkIcon } from "./icons";

const never = () => () => {};

function copyText(text: string, field: HTMLInputElement | null): Promise<void> {
  if (navigator.clipboard) return navigator.clipboard.writeText(text);
  // Plain http on a site network has no clipboard access, so copy it out of the box.
  field?.select();
  return document.execCommand("copy") ? Promise.resolve() : Promise.reject(new Error("copy"));
}

/** Opens the phone's share sheet. Closing it again isn't an error. */
export const shareLink = (data: { title: string; text: string; url: string }): Promise<void> =>
  navigator.share ? navigator.share(data).catch(() => {}) : Promise.resolve();

export function ShareLink({ url, title, text }: { url: string; title: string; text: string }) {
  const canShare = useSyncExternalStore(never, () => "share" in navigator, () => false);
  const [box, setBox] = useState<HTMLInputElement | null>(null);
  const [said, setSaid] = useState("");
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2">
        {canShare && (
          <button className="btn btn-main flex-1" onClick={() => void shareLink({ title, text, url })}>
            <LinkIcon /> Share
          </button>
        )}
        <button
          className={`btn flex-1 ${canShare ? "" : "btn-main"}`}
          onClick={() =>
            void copyText(url, box).then(
              () => setSaid("Copied. Paste it into a message to your client."),
              () => {
                box?.select();
                setSaid("Hold your finger on the link to copy it.");
              },
            )
          }
        >
          Copy link
        </button>
      </div>
      <input ref={setBox} className="field text-base" readOnly value={url} aria-label="Private link" onFocus={(event) => event.target.select()} />
      <p role="status" className="font-bold empty:hidden">
        {said}
      </p>
    </div>
  );
}
