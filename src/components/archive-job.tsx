"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiError, callApi } from "@/lib/api-client";
import { Notice } from "./notice";

export function ArchiveJob({ id, archived }: { id: string; archived: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function change() {
    setBusy(true);
    try {
      await callApi(`/api/jobs/${id}`, { method: "PATCH", body: { archived: !archived } });
      setError(null);
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That didn't work. Try again.");
    }
    setBusy(false);
  }
  return (
    <div className="grid gap-3">
      {error && <Notice alert>{error}</Notice>}
      <button className="btn" onClick={change} disabled={busy}>
        {archived ? "Bring this job back" : "Archive this job"}
      </button>
    </div>
  );
}
