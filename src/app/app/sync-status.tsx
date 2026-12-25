"use client";

import { SignalOffIcon } from "@/components/icons";
import { Notice } from "@/components/notice";
import { saveAsFile } from "@/lib/offline/save-file";
import { retryProblems, useApp } from "@/lib/offline/store";
import { go } from "@/lib/use-view";

const extrasText = (n: number) => `${n} ${n === 1 ? "extra" : "extras"}`;

/** Says what this phone still holds and what will happen to it. Quiet when there is nothing to say. */
export function SyncStatus() {
  const { waiting, problems, signedOut, reachable, sending } = useApp();
  const one = waiting.extras === 1;
  const parts: React.ReactNode[] = [];

  if (signedOut) {
    parts.push(
      <Notice key="out" alert>
        <p className="font-bold">
          {waiting.extras ? `Sign in to finish saving ${extrasText(waiting.extras)}` : "Sign in again to see the latest"}
        </p>
        {waiting.extras > 0 && (
          <p>
            {one ? "It is" : "They are"} safe on this phone. Use the same account, and {one ? "it finishes saving by itself" : "they finish saving by themselves"}.
          </p>
        )}
        <a className="btn mt-3" href="/login?next=/app">
          Sign in
        </a>
      </Notice>,
    );
  }
  if (problems.length) {
    parts.push(
      <Notice key="problems" alert>
        <p className="font-bold">Needs attention</p>
        <ul className="grid gap-2">
          {problems.map((problem, i) => (
            <li key={`${problem.extraId}-${i}`}>
              {problem.message}{" "}
              {problem.signed ? (
                <button className="min-h-12 font-bold text-chalk underline" onClick={() => void saveAsFile(problem.signed!)}>
                  Save the signed copy as a file
                </button>
              ) : (
                <button className="min-h-12 font-bold text-chalk underline" onClick={() => go("price", problem.extraId)}>
                  Open it
                </button>
              )}
            </li>
          ))}
        </ul>
        <button className="btn mt-2" onClick={() => void retryProblems()}>
          Try again
        </button>
      </Notice>,
    );
  }
  if (!signedOut && (waiting.extras || !reachable)) {
    parts.push(
      <div key="waiting" className="flex gap-3 rounded border border-kerb bg-white px-4 py-3" role="status">
        {reachable ? null : <SignalOffIcon className="mt-0.5" />}
        <p>
          <strong className="block">
            {waiting.extras
              ? reachable
                ? `Saving ${extrasText(waiting.extras)}${waiting.photos ? ` and ${waiting.photos} ${waiting.photos === 1 ? "photo" : "photos"}` : ""}`
                : `${extrasText(waiting.extras)} on this phone, waiting for signal`
              : "No signal"}
          </strong>
          {waiting.extras
            ? sending && reachable
              ? "Keep ExtraNod open until this is done."
              : `${one ? "It saves by itself" : "They save by themselves"} when you have signal and ExtraNod is open. Nothing uploads while the app is closed.`
            : "Photograph and price as usual. It saves when you have signal and ExtraNod is open."}
        </p>
      </div>,
    );
  }
  return parts.length ? <div className="mb-4 grid gap-3">{parts}</div> : null;
}
