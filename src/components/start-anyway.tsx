"use client";

import { useState } from "react";
import { Field } from "@/components/ui/field";
import { ApiError, callApi } from "@/lib/api-client";
import { ChevronIcon } from "./icons";
import { Notice } from "./notice";

/** Work is starting without a signature. Kept out of the way, and it asks who decided. */
export function StartAnyway({ id, client, before, after }: { id: string; client: string; before?: () => Promise<void>; after: () => void | Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function record(decidedBy: string) {
    setBusy(true);
    setError(null);
    try {
      await before?.();
      await callApi(`/api/extras/${id}/risk`, { body: { decidedBy } });
      await after();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="group border-b border-kerb">
      <summary className="flex min-h-14 list-none items-center justify-between py-2 font-bold [&::-webkit-details-marker]:hidden">
        Start without approval
        <ChevronIcon className="group-open:rotate-180" />
      </summary>
      <form
        className="grid gap-4 pt-1 pb-6"
        onSubmit={(event) => {
          event.preventDefault();
          void record(String(new FormData(event.currentTarget).get("decidedBy")));
        }}
      >
        <p>If the work can&apos;t wait, record who decided. The plate stays red until {client} signs, and the record can&apos;t be removed.</p>
        <Field label="Who decided to start" name="decidedBy" required minLength={2} maxLength={100} autoComplete="name" />
        {error && <Notice alert>{error}</Notice>}
        <button className="btn" disabled={busy}>
          {busy ? "Saving" : "Record the start at our own risk"}
        </button>
      </form>
    </details>
  );
}
