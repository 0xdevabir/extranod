"use client";

import { useState } from "react";
import { AlertIcon, TickIcon } from "@/components/icons";
import { Notice } from "@/components/notice";
import { ApiError, callApi } from "@/lib/api-client";
import type { CheckPart, RecordCheck } from "@/server/check";

function Part({ part }: { part: CheckPart }) {
  return (
    <li className="flex gap-2 border-t border-kerb py-2">
      {part.problem ? <AlertIcon /> : <TickIcon />}
      <span className={part.problem ? "font-bold" : ""}>
        {part.name} {part.problem ?? "as signed"}
      </span>
    </li>
  );
}

/** Works out the fingerprints again from what is stored now and says which part no longer matches. */
export function CheckRecord({ id }: { id: string }) {
  const [result, setResult] = useState<RecordCheck | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function check() {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await callApi<RecordCheck>(`/api/extras/${id}/check`));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That didn't work. Try again.");
    }
    setBusy(false);
  }

  return (
    <section>
      <h2 className="text-xl">Has anything changed since it was signed?</h2>
      <p className="mt-1">This works out the fingerprint again from the stored text, signature and photo files, for every answered version of this extra.</p>
      <button className="btn mt-4 w-full" disabled={busy} onClick={() => void check()}>
        {busy ? "Checking" : "Check record"}
      </button>
      <div className="mt-4" aria-live="polite">
        {error && <Notice alert>{error}</Notice>}
        {result && (
          <div className="panel p-4">
            <p className="sign text-xl">{result.ok ? "Nothing has changed" : "This record has been changed"}</p>
            {result.versions.map((version) => (
              <div key={version.number} className="mt-3">
                <h3 className="mb-2 text-lg">Version {version.number}</h3>
                <ul>
                  {version.parts.map((part) => (
                    <Part key={part.name} part={part} />
                  ))}
                </ul>
              </div>
            ))}
            <ul className="mt-3">
              <Part part={result.history} />
            </ul>
          </div>
        )}
      </div>
      <p className="mt-4 text-sm">
        What this can&apos;t do: someone in full control of the computer that runs ExtraNod could rewrite a record and its fingerprint together. That is why
        both of you should keep a copy. If the fingerprint on your client&apos;s copy is the same as on yours, it is the same record.
      </p>
    </section>
  );
}
