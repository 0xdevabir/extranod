"use client";

import { useState } from "react";
import { AnswerForm } from "@/components/answer-form";
import { ClientView } from "@/components/client-view";
import { GatePlate } from "@/components/gate-plate";
import { Notice } from "@/components/notice";
import { Photos } from "@/components/photos";
import { priceOf } from "@/lib/draft";
import { gateFor } from "@/lib/gate";
import type { LocalDraft } from "@/lib/offline/db";
import { mergeExtras, totalsOf } from "@/lib/offline/merge";
import { answerOnPhone, useApp } from "@/lib/offline/store";
import { usePhotoUrl } from "@/lib/offline/use-photo";
import { shownFrom, type Shown } from "@/lib/record";
import { go } from "@/lib/use-view";
import type { JobView } from "@/server/jobs";

/** One picture per hook, because the number of photos can change. */
function LocalPhotos({ ids, urls = [] }: { ids: string[]; urls?: (string | null)[] }) {
  const id = ids[urls.length];
  return id ? <NextPhoto id={id} ids={ids} urls={urls} /> : <Photos urls={urls} />;
}
function NextPhoto({ id, ids, urls }: { id: string; ids: string[]; urls: (string | null)[] }) {
  return <LocalPhotos ids={ids} urls={[...urls, usePhotoUrl(id, "full")]} />;
}

/** The contractor's phone in the client's hand: no menus, no costs, one way out. */
export function SignView({ extraId, draft, job }: { extraId: string; draft: LocalDraft | null; job: JobView | null }) {
  const app = useApp();
  const [answered, setAnswered] = useState<Shown | null>(null);
  const rows = mergeExtras(app);
  const row = rows.find((r) => r.id === extraId);
  const business = app.boot?.business;
  const handBack = (
    <button className="btn w-full" onClick={() => go(answered || !draft ? "home" : "price", answered ? null : draft?.id, { replace: true })}>
      Hand back to {business?.name ?? "your contractor"}
    </button>
  );

  if (answered && row) {
    const gate = gateFor({ latest: { ...row.latest, totalMinor: row.totalMinor }, approved: row.approved, ownRisk: row.ownRisk, clientName: answered.clientName });
    return (
      <div className="grid gap-5 pt-2" role="status">
        <h1 className="text-3xl">{row.latest.status === "approved" ? "Thank you, that's signed" : "Thank you, that's recorded"}</h1>
        <GatePlate gate={gate} />
        {/* Above the notice, which goes away once saved: a button must not move under a thumb. */}
        {handBack}
        {row.unsavedAnswer && (
          <Notice>
            <p className="font-bold">Signed on this phone, not saved yet.</p>
            <p>Keep this phone and don&apos;t clear the browser. It saves by itself when there is signal and ExtraNod is open.</p>
          </Notice>
        )}
      </div>
    );
  }

  const price = draft && priceOf(draft.content);
  if (!draft?.content.money || !price || !job || !business) {
    return (
      <div className="grid gap-5 pt-2">
        <p>This extra has already been answered or was deleted.</p>
        {handBack}
      </div>
    );
  }
  const before = row?.approved;
  const shown = shownFrom({ ...draft.content, money: draft.content.money }, price, {
    extraNumber: row?.number ?? null,
    versionNumber: row?.latest.number ?? 1,
    cancels: draft.cancels,
    businessName: business.name,
    businessPhone: business.phone,
    jobName: job.name,
    clientName: job.clientName,
    replaces: before ? { number: before.number, totalMinor: before.totalMinor, addedDays: before.addedDays } : null,
  });
  const { newTotalMinor } = totalsOf(job, rows);

  return (
    <div className="pt-2 pb-8">
      <ClientView shown={shown} jobTotalMinor={newTotalMinor} photos={<LocalPhotos ids={draft.content.photoIds} />}>
        <AnswerForm
          shown={shown}
          reasonNeeded={false}
          send={async (answer) => {
            const after = newTotalMinor + shown.totalMinor - (shown.replaces?.totalMinor ?? 0);
            const problem = await answerOnPhone(draft.id, shown, after, answer);
            if (!problem) {
              setAnswered(shown);
              window.scrollTo(0, 0);
            }
            return problem;
          }}
        />
      </ClientView>
      <div className="mt-8 border-t border-kerb pt-6">{handBack}</div>
    </div>
  );
}
