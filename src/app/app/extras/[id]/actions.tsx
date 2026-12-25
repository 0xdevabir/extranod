"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LocalTime } from "@/components/local-time";
import { Notice } from "@/components/notice";
import { ShareLink } from "@/components/share-link";
import { StartAnyway } from "@/components/start-anyway";
import { ApiError, callApi } from "@/lib/api-client";
import { billingNote } from "@/lib/ledger";
import { formatMoney } from "@/lib/money";
import type { ExtraPage } from "@/server/extra-page";
import type { QuestionView } from "@/server/links";

/** Runs one call, then shows the page as it is now. */
export function useAction() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const act = async (path: string, options: { method?: string; body?: unknown }) => {
    setBusy(true);
    setError(null);
    try {
      await callApi(path, options);
      router.refresh();
      return true;
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That didn't work. Try again.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { act, busy, error };
}

/** Takes the extra off the "Needs you" list once its page has been opened. */
export function MarkOpened({ id }: { id: string }) {
  useEffect(() => {
    void callApi(`/api/extras/${id}/opened`, { method: "POST" }).catch(() => {});
  }, [id]);
  return null;
}

export function RiskForm({ id, client }: { id: string; client: string }) {
  const router = useRouter();
  return <StartAnyway id={id} client={client} after={() => router.refresh()} />;
}

/** Keeps count of what is on a bill. ExtraNod doesn't make or send bills. */
export function Billing({ id, approvedMinor, billedMinor, billedAt, currency }: { id: string; approvedMinor: number; billedMinor: number; billedAt: string | null; currency: string }) {
  const { act, busy, error } = useAction();
  const note = billingNote(approvedMinor, billedMinor, currency);
  if (!note && !billedAt) return null;
  const left = approvedMinor - billedMinor;
  const post = (body: object) => void act(`/api/extras/${id}/billed`, { body });
  return (
    <section className="panel p-4">
      <h2 className="text-xl">Billing</h2>
      {error && (
        <div className="mt-3">
          <Notice alert>{error}</Notice>
        </div>
      )}
      <p className="mt-1">
        {billedAt && (
          <>
            {formatMoney(billedMinor, currency)} marked as billed on <LocalTime at={billedAt} dateOnly />.{" "}
          </>
        )}
        {left !== 0 && `${note}.`}
      </p>
      {left !== 0 && (
        <button className="btn mt-4 w-full" disabled={busy} onClick={() => post({ billed: true, totalMinor: approvedMinor })}>
          {left > 0 ? "Mark as billed" : "Mark as taken off"}
        </button>
      )}
      {billedAt && (
        <button className="btn btn-quiet mt-1 w-full" disabled={busy} onClick={() => post({ billed: false })}>
          Undo the last mark
        </button>
      )}
    </section>
  );
}

export function LinkPanel({
  versionId,
  rev,
  link,
  decided,
  client,
  share,
  isNew,
  isLocal,
}: {
  versionId: string;
  rev: number;
  link: ExtraPage["link"];
  decided: boolean;
  client: string;
  share: { title: string; text: string };
  isNew: boolean;
  isLocal: boolean;
}) {
  const { act, busy, error } = useAction();
  const make = () => void act(`/api/versions/${versionId}/link`, { body: { rev } });
  const url = link?.url;
  return (
    <section className="panel p-4">
      <h2 className="text-xl">{decided ? `${client}'s copy` : url && isNew ? "The link is ready" : "Private link"}</h2>
      {error && (
        <div className="mt-3">
          <Notice alert>{error}</Notice>
        </div>
      )}
      {url ? (
        <>
          <p className="mt-1 mb-4">
            {decided ? "It opens the signed copy, and nothing else." : link.seenAt ? "" : isNew ? `If you haven't sent it to ${client} yet, do it here.` : `${client} hasn't opened it yet.`}
            {!decided && link.seenAt && (
              <>
                {client} opened it on <LocalTime at={link.seenAt} />.
              </>
            )}{" "}
            It works until <LocalTime at={link.expiresAt} dateOnly />.
          </p>
          <ShareLink url={url} {...share} />
          {isLocal && (
            <p className="mt-3 border-l-8 border-tape pl-3 text-sm">
              This copy of ExtraNod runs on this computer only, so the link won&apos;t open on another phone. The README says how to change that.
            </p>
          )}
          <button className="btn btn-quiet mt-1 w-full" disabled={busy} onClick={() => void act(`/api/links/${link.id}`, { method: "DELETE" })}>
            Turn off this link
          </button>
        </>
      ) : (
        <>
          <p className="mt-1 mb-4">
            {decided ? `Give ${client} a link to the signed copy, to read or print for 90 days.` : `There is no working link, so ${client} can't answer yet.`}
          </p>
          <button className="btn w-full" disabled={busy} onClick={make}>
            {decided ? "Make a link to the copy" : "Make a new link"}
          </button>
        </>
      )}
    </section>
  );
}

export function QuestionList({ questions, client }: { questions: QuestionView[]; client: string }) {
  if (!questions.length) return null;
  return (
    <section>
      <h2 className="mb-2 text-xl">Questions from {client}</h2>
      <ul className="grid gap-3">
        {questions.map((question) => (
          <li key={question.id} className="panel grid gap-3 px-4 py-3 [overflow-wrap:anywhere] whitespace-pre-line">
            <p className="font-bold">{question.body}</p>
            {question.answer ? <p className="border-l-8 border-tape pl-3">{question.answer}</p> : <AnswerQuestion id={question.id} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

function AnswerQuestion({ id }: { id: string }) {
  const [text, setText] = useState("");
  const { act, busy, error } = useAction();
  return (
    <form
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void act(`/api/questions/${id}/answer`, { body: { answer: text } });
      }}
    >
      <label htmlFor={`answer-${id}`} className="sr-only">
        Your answer
      </label>
      <textarea id={`answer-${id}`} className="field" rows={2} maxLength={1000} required value={text} placeholder="Your answer" onChange={(event) => setText(event.target.value)} />
      {error && <Notice alert>{error}</Notice>}
      <button className="btn" disabled={busy}>
        Send answer
      </button>
      <p className="text-sm">It shows on the same link. You can&apos;t change it afterwards.</p>
    </form>
  );
}
