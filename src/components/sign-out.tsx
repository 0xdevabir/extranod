"use client";

import { useState } from "react";
import { callApi } from "@/lib/api-client";
import { forgetUser } from "@/lib/who";
import { Notice } from "./notice";

export function SignOut() {
  const [error, setError] = useState(false);
  async function signOut() {
    try {
      await callApi("/api/auth/logout", { method: "POST" });
      forgetUser();
      window.location.assign("/login");
    } catch {
      setError(true);
    }
  }
  return (
    <div className="grid gap-3">
      {error && <Notice alert>You need signal to sign out. Try again in a moment.</Notice>}
      <button className="btn" onClick={signOut}>
        Sign out
      </button>
    </div>
  );
}
