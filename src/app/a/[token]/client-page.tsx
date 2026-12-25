"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AnswerForm, type ClientAnswer } from "@/components/answer-form";
import { ClientView } from "@/components/client-view";
import { Docket } from "@/components/docket";
import { LocalTime } from "@/components/local-time";
import { Notice } from "@/components/notice";
import { Photos } from "@/components/photos";
import { PrintButton } from "@/components/print-button";
import { Refresh } from "@/components/refresh";
import { SignedBlock } from "@/components/signed-block";
import { ApiError, callApi } from "@/lib/api-client";
import { newId } from "@/lib/id";
import type { RecordContent } from "@/lib/record";
import type { LinkDecideInput } from "@/lib/schemas";
import type { Decision } from "@/lib/types";
import type { LinkDecision, QuestionView } from "@/server/links";
import type { DecisionView } from "@/server/records";

const SEEN_AFTER_MS = 2_000;

type Props = {
  token: string;
  shown: RecordContent;
  photos: string[];
  contentHash: string;
  jobTotalMinor: number;
  totalWithMinor: number;
  decision: DecisionView | null;
  until: string | null;
  replacedBy: number | null;
  questions: QuestionView[];
  isOwner: boolean;
  isDemo: boolean;
};

function Questions({ questions, businessName }: { questions: QuestionView[]; businessName: string }) {
  if (!questions.length) return null;
  return (
    <section className="mt-8">
      <h2 className="mb-2 text-xl">Your questions</h2>
      <ul className="grid gap-3">
        {questions.map((question) => (
          <li key={question.id} className="panel px-4 py-3 [overflow-wrap:anywhere] whitespace-pre-line">
            <p>{question.body}</p>
            {question.answer ? (
              <p className="mt-2 border-l-8 border-tape pl-3">
                <strong className="block">{businessName}</strong>
                {question.answer}
              </p>
            ) : (
              <p className="mt-2 text-sm">Sent. The answer will show here, on this same link.</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function AskQuestion({ token, businessName, onAsked }: { token: string; businessName: string; onAsked: () => void }) {
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState("");
  // Made once per question, so a second tap on a bad connection doesn't ask twice.
  const [id, setId] = useState(newId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return (
      <button className="btn btn-quiet" onClick={() => setOpen(true)}>
        Ask a question
      </button>
    );
  }
  async function send() {
    if (body.trim().length < 2) return setError("Type your question first.");
    setBusy(true);
    setError(null);
    try {
      await callApi(`/a/${token}/question`, { body: { id, body } });
      setId(newId());
      setBody("");
      setOpen(false);
      onAsked();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That didn't send. Try again.");
    }
    setBusy(false);
  }
  return (
    <div className="grid gap-3 border-t border-kerb pt-4">
      <label htmlFor="question" className="font-bold">
        Your question for {businessName}
      </label>
      <textarea id="question" className="field" rows={3} maxLength={1000} value={body} onChange={(event) => setBody(event.target.value)} />
      {error && <Notice alert>{error}</Notice>}
      <button className="btn" disabled={busy} onClick={() => void send()}>
        {busy ? "Sending" : "Send question"}
      </button>
    </div>
  );
}

/** The client's side of a private link: read it, then approve, decline or ask. Afterwards it is their copy. */
export function ClientPage({ token, shown, photos, contentHash, jobTotalMinor, totalWithMinor, decision, until, replacedBy, questions, isOwner, isDemo }: Props) {
  const router = useRouter();
  const [justSaid, setJustSaid] = useState<Decision | null>(null);

  // A message app that only fetches the page never gets here, and neither does a tab nobody looks at.
  const count = !decision && !isOwner;
  useEffect(() => {
    if (!count) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const watch = () => {
      clearTimeout(timer);
      if (document.visibilityState === "visible") {
        timer = setTimeout(() => void callApi(`/a/${token}/seen`, { method: "POST" }).catch(() => {}), SEEN_AFTER_MS);
      }
    };
    watch();
    document.addEventListener("visibilitychange", watch);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", watch);
    };
  }, [count, token]);

  async function send(answer: ClientAnswer): Promise<string | null> {
    const body: LinkDecideInput = { contentHash, shownJobTotalMinor: totalWithMinor, ...answer, deviceAt: new Date().toISOString() };
    try {
      const { outcome, decision: stored } = await callApi<LinkDecision>(`/a/${token}/decide`, { body });
      if (outcome === "saved") setJustSaid(stored);
      window.scrollTo(0, 0);
      router.refresh();
      return null;
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      if (error.status === 409 || error.status === 410) router.refresh();
      return error.offline ? "No signal, so nothing has been sent. Your answer is still here. Try again when you have some." : error.message;
    }
  }

  const thanks = justSaid === "approved" ? "Thank you, that's signed" : "Thank you, that's recorded";
  if (!decision && justSaid) return <h1 className="text-3xl" role="status">{thanks}</h1>;

  if (decision) {
    const approved = decision.decision === "approved";
    const heading = justSaid
      ? thanks
      : shown.cancels
        ? approved ? "Cancelling this extra is agreed" : "This extra stays as it was"
        : approved ? "This extra is approved" : "This extra was declined";
    return (
      <>
        <Refresh />
        {/* Read as a page, printed as the same record the contractor keeps. */}
        <div className="hidden print:block">
          <Docket record={shown} decision={decision} photos={photos} replacedBy={replacedBy} demo={isDemo} />
        </div>
        <div className="print:hidden">
        <ClientView
          shown={shown}
          photos={<Photos urls={photos} />}
          jobTotalMinor={jobTotalMinor}
          decided={{ heading, approved, jobTotalMinor: decision.shownJobTotalMinor }}
        >
          {replacedBy && (
            <div className="mt-6">
              <Notice info>Version {replacedBy} has been approved since, and takes the place of this one.</Notice>
            </div>
          )}
          <div className="mt-8">
            <SignedBlock decision={decision} clientName={shown.clientName} />
          </div>
          <Questions questions={questions} businessName={shown.businessName} />
          <div className="mt-8 grid gap-3">
            {until && (
              <p>
                This is your copy. The link opens it until <LocalTime at={until} dateOnly />, so print or save it if you want to keep it longer.
              </p>
            )}
            <PrintButton />
          </div>
        </ClientView>
        </div>
      </>
    );
  }

  return (
    <>
      <Refresh />
      {isOwner && (
        <div className="mb-6">
          <Notice info>
            <p className="font-bold">This is what your client sees.</p>
            <p>You are signed in as {shown.businessName}, so the buttons to answer are left out. To sign on your phone, use Get signature.</p>
          </Notice>
        </div>
      )}
      <ClientView shown={shown} photos={<Photos urls={photos} />} jobTotalMinor={jobTotalMinor}>
        <Questions questions={questions} businessName={shown.businessName} />
        {!isOwner && (
          <AnswerForm shown={shown} reasonNeeded send={send}>
            <AskQuestion token={token} businessName={shown.businessName} onAsked={() => router.refresh()} />
          </AnswerForm>
        )}
      </ClientView>
    </>
  );
}
