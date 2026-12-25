"use client";

import { useState } from "react";
import { Notice } from "@/components/notice";
import { Field } from "@/components/ui/field";
import { ApiError, callApi } from "@/lib/api-client";
import { newId } from "@/lib/id";
import { decimalsOf, parseMoney, toInput } from "@/lib/money";
import { rememberJob } from "@/lib/who";
import type { JobView } from "@/server/jobs";

export function JobForm({
  job,
  currency,
  priceLocked = false,
  submitLabel,
  onSaved,
}: {
  job?: JobView;
  currency: string;
  priceLocked?: boolean;
  submitLabel: string;
  onSaved?: (job: JobView) => void;
}) {
  const [id] = useState(() => job?.id ?? newId());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [priceError, setPriceError] = useState<string | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "");
    const price = priceLocked && job ? { ok: true as const, value: job.originalMinor } : parseMoney(text("original"), currency);
    if (!price.ok) return setPriceError(price.error);
    setPriceError(null);
    setError(null);
    setBusy(true);
    const fields = {
      name: text("name"),
      clientName: text("clientName"),
      address: text("address"),
      originalMinor: price.value,
      plannedFinish: text("plannedFinish"),
    };
    try {
      const saved = job
        ? await callApi<{ job: JobView }>(`/api/jobs/${id}`, { method: "PATCH", body: fields })
        : await callApi<{ job: JobView }>("/api/jobs", { body: { id, ...fields } });
      if (!job) rememberJob(id);
      if (onSaved) onSaved(saved.job);
      else window.location.assign(job ? `/app/jobs/${id}` : "/app");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That didn't save. Try again.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-5">
      <Field label="Job name" name="name" placeholder="Bathroom, 14 Mill Lane" defaultValue={job?.name} required maxLength={80} />
      <Field
        label={`Price the client agreed to pay, including any tax (${currency})`}
        name="original"
        inputMode="decimal"
        autoComplete="off"
        defaultValue={job ? toInput(job.originalMinor, decimalsOf(currency)) : ""}
        disabled={priceLocked}
        required
        error={priceError}
        hint={priceLocked ? "Locked, because the client has signed an extra on this job." : undefined}
      />
      <Field
        label="Client name (optional)"
        name="clientName"
        autoComplete="off"
        maxLength={100}
        defaultValue={job?.clientName ?? ""}
        hint="Fills in the name when they sign."
      />
      <Field label="Address (optional)" name="address" autoComplete="off" maxLength={200} defaultValue={job?.address ?? ""} />
      <Field label="Planned finish (optional)" name="plannedFinish" type="date" defaultValue={job?.plannedFinish ?? ""} />
      {error && <Notice alert>{error}</Notice>}
      <button className="btn btn-main" disabled={busy}>
        {busy ? "Saving" : submitLabel}
      </button>
    </form>
  );
}
