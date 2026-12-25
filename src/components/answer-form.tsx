"use client";

import { useId, useState } from "react";
import { Notice } from "@/components/notice";
import { Check } from "@/components/ui/check";
import { Field } from "@/components/ui/field";
import { approveLabel, SMALL_PRINT, statementFor, type Shown } from "@/lib/record";
import { signatureProblem, type Signature, type Stroke } from "@/lib/signature";
import type { Decision } from "@/lib/types";
import { SignaturePad } from "./signature-pad";

export type ClientAnswer = { decision: Decision; declineReason: string | null; signerName: string; signature: Signature | null };

/** Where a client approves or declines. `send` returns a sentence if it didn't work, and what they typed stays. */
export function AnswerForm({
  shown,
  reasonNeeded,
  send,
  children,
}: {
  shown: Shown;
  /** By link the contractor isn't standing there to hear why. */
  reasonNeeded: boolean;
  send: (answer: ClientAnswer) => Promise<string | null>;
  children?: React.ReactNode;
}) {
  const id = useId();
  const [name, setName] = useState(shown.clientName ?? "");
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [typed, setTyped] = useState(false);
  const [isMine, setIsMine] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ at: "name" | "sign" | "reason" | "send"; text: string } | null>(null);
  const errorAt = (at: string) => (error?.at === at ? error.text : null);

  async function submit(decision: Decision) {
    const signerName = name.trim();
    if (signerName.length < 2) return setError({ at: "name", text: "Type your full name." });
    if (decision === "approved") {
      const problem = typed ? (isMine ? null : "Tick the box to say this is your signature.") : signatureProblem(strokes);
      if (problem) return setError({ at: "sign", text: problem });
    } else if (reasonNeeded && reason.trim().length < 3) {
      return setError({ at: "reason", text: `Say why in a few words, so ${shown.businessName} can put it right.` });
    }
    setError(null);
    setBusy(true);
    const problem = await send({
      decision,
      signerName,
      declineReason: decision === "declined" ? reason.trim() || null : null,
      signature: decision === "declined" ? null : typed ? { kind: "typed" } : { kind: "drawn", strokes },
    }).catch(() => "That didn't work. Nothing has been sent. Try again.");
    if (problem) {
      setError({ at: "send", text: problem });
      setBusy(false);
    }
  }

  const nameField = (
    <Field label="Your name" value={name} maxLength={100} autoComplete="name" error={errorAt("name")} onChange={(event) => setName(event.target.value)} />
  );
  const sendError = errorAt("send") && <Notice alert>{errorAt("send")}</Notice>;

  if (declining) {
    return (
      <section className="mt-8 grid gap-5 border-t-4 border-ink pt-6" aria-labelledby={`${id}-no`}>
        <h2 id={`${id}-no`} className="text-2xl">
          {shown.cancels ? "Keep this extra as it was" : "Decline this extra"}
        </h2>
        <div>
          <label htmlFor={`${id}-reason`} className="mb-1.5 block font-bold">
            {reasonNeeded ? "Why?" : "Why? (optional)"}
          </label>
          <textarea
            id={`${id}-reason`}
            className="field"
            rows={3}
            maxLength={500}
            value={reason}
            aria-invalid={errorAt("reason") ? true : undefined}
            aria-describedby={errorAt("reason") ? `${id}-reason-note` : undefined}
            onChange={(event) => setReason(event.target.value)}
          />
          {errorAt("reason") && (
            <p id={`${id}-reason-note`} className="mt-1.5 text-sm font-bold" role="alert">
              {errorAt("reason")}
            </p>
          )}
        </div>
        {nameField}
        {sendError}
        <button className="btn btn-main" disabled={busy} onClick={() => void submit("declined")}>
          {busy ? "Saving" : shown.cancels ? "Don't cancel it" : "Decline"}
        </button>
        <button className="btn btn-quiet" disabled={busy} onClick={() => setDeclining(false)}>
          Go back
        </button>
      </section>
    );
  }

  return (
    <section className="mt-8 grid gap-4 border-t-4 border-ink pt-6">
      <p>{statementFor("approved", shown.cancels)}</p>
      {nameField}
      <div>
        {typed ? (
          <>
            <p className="grid min-h-24 place-items-center rounded-sm border-2 border-ink bg-white px-4 text-center text-2xl break-words">{name.trim() || "Your name"}</p>
            <Check checked={isMine} onChange={setIsMine}>
              This is my signature
            </Check>
          </>
        ) : (
          <SignaturePad strokes={strokes} onChange={setStrokes} describedBy={errorAt("sign") ? `${id}-sign` : undefined} />
        )}
        {errorAt("sign") && (
          <p id={`${id}-sign`} className="mt-1.5 text-sm font-bold" role="alert">
            {errorAt("sign")}
          </p>
        )}
        <div className="flex flex-wrap justify-between">
          <button className="min-h-12 pr-3 text-chalk underline" onClick={() => setTyped(!typed)}>
            {typed ? "Draw my signature instead" : "Type my name instead"}
          </button>
          {!typed && strokes.length > 0 && (
            <button className="min-h-12 pl-3 text-chalk underline" onClick={() => setStrokes([])}>
              Clear signature
            </button>
          )}
        </div>
      </div>
      {sendError}
      <button className="btn btn-main min-h-16 text-2xl" disabled={busy} onClick={() => void submit("approved")}>
        {busy ? "Saving" : approveLabel(shown)}
      </button>
      <button className="btn" disabled={busy} onClick={() => setDeclining(true)}>
        {shown.cancels ? "Don't cancel it" : "Decline"}
      </button>
      {children}
      <p className="text-sm">{SMALL_PRINT}</p>
    </section>
  );
}
