"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LinkIcon, PenIcon } from "@/components/icons";
import { shareLink } from "@/components/share-link";
import { ApiError } from "@/lib/api-client";
import { notReady } from "@/lib/draft";
import { shareText } from "@/lib/link-note";
import type { LocalDraft } from "@/lib/offline/db";
import { refresh, sendLink, settledDraft, updateDraft, useApp } from "@/lib/offline/store";
import { go } from "@/lib/use-view";
import type { JobView } from "@/server/jobs";

/** The two ways to get an answer, fixed under the thumb. */
export function SendBar({ draft, job, children }: { draft: LocalDraft; job: JobView | null; children: React.ReactNode }) {
  const { boot, reachable } = useApp();
  const router = useRouter();
  const [asked, setAsked] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const sent = useRef(false);
  // Once it is sent the draft is finished here, but only drop it after this screen has gone.
  useEffect(
    () => () => {
      if (sent.current) void refresh();
    },
    [],
  );

  // The same price can be asked again after a no. Otherwise a new version has to differ from the last.
  const declined = boot?.extras.find((extra) => extra.id === draft.id)?.latest.status === "declined";
  const troubleWith = ({ content, jobId, cancels, untouched }: LocalDraft) =>
    notReady(content, jobId, cancels) ?? (untouched && !cancels && !declined ? "Nothing has changed yet. Change something, or keep the version you have." : null);

  const starting = useRef(false);
  async function begin(next: () => void | Promise<void>) {
    if (starting.current) return;
    starting.current = true;
    try {
      // What is stored, not what is on the screen: the price may have been tapped a moment ago.
      const now = await settledDraft(draft.id);
      if (!now) return;
      if (troubleWith(now)) return setAsked(true);
      if (now.untouched) await updateDraft(now.id, (content) => content);
    } finally {
      starting.current = false;
    }
    await next();
  }

  async function send() {
    setSending(true);
    setSendError(null);
    try {
      const url = await sendLink(draft.id);
      sent.current = true;
      await shareLink({ title: "Extra work to approve", text: shareText(boot!.business.name, job!.name), url });
      router.push(`/app/extras/${draft.id}?new=1`);
    } catch (error) {
      setSendError(error instanceof ApiError ? error.message : "That didn't work. Nothing was sent. Try again.");
      setSending(false);
    }
  }

  const stopped = asked ? troubleWith(draft) : null;
  return (
    <div className="fixed inset-x-0 bottom-0 z-10 border-t border-kerb bg-white px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto max-w-[25.5rem]">
        <p className="mb-2 flex items-baseline justify-between gap-3" aria-live="polite">
          {children}
        </p>
        {(stopped || (reachable && sendError)) && (
          <p className="mb-2 font-bold" role="alert">
            {stopped ?? sendError}
          </p>
        )}
        {!reachable && <p className="mb-2 text-sm">Send link needs signal. You can still get a signature on this phone.</p>}
        <div className="grid grid-cols-[3fr_2fr] gap-2">
          <button className="btn btn-main px-2" disabled={sending} onClick={() => void begin(() => go("sign", draft.id))}>
            <PenIcon /> Get signature
          </button>
          <button className="btn px-2" disabled={sending} onClick={() => void begin(send)}>
            <LinkIcon /> {sending ? "Saving" : "Send link"}
          </button>
        </div>
      </div>
    </div>
  );
}
