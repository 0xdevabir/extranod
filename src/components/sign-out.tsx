"use client";

import { useState } from "react";
import { callApi } from "@/lib/api-client";
import { countUnsaved, forgetThisPhone } from "@/lib/offline/store";
import { forgetUser } from "@/lib/who";
import { Notice } from "./notice";

export function SignOut() {
  const [problem, setProblem] = useState(false);
  const [unsaved, setUnsaved] = useState(0);

  async function signOut(anyway: boolean) {
    const count = await countUnsaved().catch(() => 0);
    if (count && !anyway) return setUnsaved(count);
    try {
      await callApi("/api/auth/logout", { method: "POST" });
    } catch {
      return setProblem(true);
    }
    if (!count) await forgetThisPhone().catch(() => {});
    forgetUser();
    window.location.assign("/login");
  }

  return (
    <div className="grid gap-3">
      {problem && <Notice alert>You need signal to sign out. Try again in a moment.</Notice>}
      {unsaved > 0 ? (
        <Notice alert>
          <p className="font-bold">
            {unsaved === 1 ? "1 extra is" : `${unsaved} extras are`} only on this phone
          </p>
          <p>
            Open ExtraNod with signal first and {unsaved === 1 ? "it saves" : "they save"} by {unsaved === 1 ? "itself" : "themselves"}. If you
            sign out now, {unsaved === 1 ? "it stays" : "they stay"} on this phone until you sign in here with the same account.
          </p>
          <div className="mt-3 grid gap-2">
            <button className="btn btn-main" onClick={() => window.location.assign("/app")}>
              Go and save {unsaved === 1 ? "it" : "them"}
            </button>
            <button className="btn" onClick={() => void signOut(true)}>
              Sign out anyway
            </button>
          </div>
        </Notice>
      ) : (
        <button className="btn" onClick={() => void signOut(false)}>
          Sign out
        </button>
      )}
    </div>
  );
}
