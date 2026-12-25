"use client";

import { useEffect, useState } from "react";
import { ServiceWorker } from "@/components/service-worker";
import { DemoStrip } from "@/components/demo-strip";
import { JobForm } from "@/components/job-form";
import { Logo } from "@/components/logo";
import { Notice } from "@/components/notice";
import { listenForPhotoProblems, openServerDraft, refresh, start, startCancel, startRevision, useApp } from "@/lib/offline/store";
import { go, useView } from "@/lib/use-view";
import { currentJob } from "@/lib/who";
import { CancelView } from "./cancel-view";
import { HomeView } from "./home-view";
import { JobsView } from "./jobs-view";
import { PriceView } from "./price-view";
import { SignView } from "./sign-view";

export function AppClient() {
  const { phase, boot, drafts, reachable, removed, signed } = useApp();
  const view = useView();
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    void start();
    return listenForPhotoProblems(setProblem);
  }, []);

  // Started on another phone, so only the server has it.
  const making = view.name === "change" || view.name === "cancel";
  const missing = phase === "ready" && !making && !!view.extraId && !drafts.some((d) => d.id === view.extraId) && !removed.includes(view.extraId) && !signed.some((item) => item.extraId === view.extraId);
  useEffect(() => {
    if (missing) void openServerDraft(view.extraId!);
  }, [missing, view.extraId]);

  // Coming from the page about one extra, to make its next version.
  useEffect(() => {
    if (phase !== "ready" || !making || !view.extraId) return;
    const id = view.extraId;
    void (view.name === "cancel" ? startCancel(id) : startRevision(id)).then((trouble) => {
      setProblem(trouble);
      go(trouble ? "home" : "price", trouble ? null : id, { replace: true });
    });
  }, [phase, making, view.name, view.extraId]);

  if (phase === "starting" || making) {
    return (
      <>
        <Logo />
        <p className="mt-8" aria-live="polite">
          {making ? "Opening this extra" : "Opening your jobs"}
        </p>
      </>
    );
  }
  if (phase === "blocked") {
    return (
      <>
        <Logo />
        <div className="mt-8">
          <Notice alert>
            This browser won&apos;t let ExtraNod keep anything on the phone, so an extra could be lost. Turn off private browsing, or free
            some space, then open ExtraNod again.
          </Notice>
        </div>
      </>
    );
  }

  const job = currentJob(boot?.jobs ?? []);
  const draft = drafts.find((d) => d.id === view.extraId);

  let screen: React.ReactNode;
  if (view.name === "jobs") screen = <JobsView current={draft ? (boot?.jobs.find((j) => j.id === draft.jobId) ?? null) : job} extraId={view.extraId} />;
  else if (view.name === "price" && draft?.cancels) screen = <CancelView key={draft.id} draft={draft} job={boot?.jobs.find((j) => j.id === draft.jobId) ?? null} />;
  else if (view.name === "price" && draft) screen = <PriceView key={draft.id} draft={draft} job={boot?.jobs.find((j) => j.id === draft.jobId) ?? null} />;
  else if (view.name === "sign" && view.extraId) screen = <SignView key={view.extraId} extraId={view.extraId} draft={draft ?? null} job={boot?.jobs.find((j) => j.id === draft?.jobId) ?? null} />;
  else if (boot && !boot.jobs.length && reachable && !drafts.length) {
    screen = (
      <>
        <Logo />
        <h1 className="mt-8 mb-2 text-3xl">Add the job you are on</h1>
        <p className="mb-6">Extras are added to its price as clients sign.</p>
        <JobForm currency={boot.business.currency} submitLabel="Add job" onSaved={() => void refresh()} />
      </>
    );
  } else screen = <HomeView job={job} />;

  return (
    <>
      {boot?.business.isDemo && <DemoStrip className="-mx-5 -mt-5 mb-4" />}
      {problem && (
        <div className="mb-4">
          <Notice alert>
            <p>{problem}</p>
            <button className="btn mt-3" onClick={() => setProblem(null)}>
              OK
            </button>
          </Notice>
        </div>
      )}
      {screen}
      <ServiceWorker />
    </>
  );
}
