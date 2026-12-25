"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Notice } from "@/components/notice";
import { Choices, Field, SelectField } from "@/components/ui/field";
import { ApiError, callApi } from "@/lib/api-client";
import { CURRENCIES, milliToInput, parsePercent, type TaxMode } from "@/lib/money";
import type { BusinessView } from "@/server/accounts";

export function BusinessForm({ business, setup = false }: { business: BusinessView; setup?: boolean }) {
  const router = useRouter();
  const [taxMode, setTaxMode] = useState<TaxMode>(business.taxMode);
  const [linkDays, setLinkDays] = useState(business.linkDays);
  const [state, setState] = useState<"idle" | "busy" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "");
    const rate = taxMode === "none" ? { ok: true as const, value: business.taxRateMilliPct } : parsePercent(text("taxRate"), 100);
    const markup = parsePercent(text("markup") || "0", 500);
    if (!rate.ok) return setError(`Tax rate: ${rate.error}`);
    if (!markup.ok) return setError(`Markup: ${markup.error}`);
    setState("busy");
    setError(null);
    try {
      await callApi("/api/business", {
        method: "PATCH",
        body: {
          name: text("name"),
          phone: text("phone"),
          currency: text("currency"),
          taxMode,
          taxName: taxMode === "none" ? business.taxName : text("taxName"),
          taxRateMilliPct: rate.value,
          defaultMarkupMilliPct: markup.value,
          linkDays,
        },
      });
      if (setup) return window.location.assign("/app");
      setState("saved");
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That didn't save. Try again.");
      setState("idle");
    }
  }

  return (
    <form onSubmit={submit} onChange={() => state === "saved" && setState("idle")} className="grid gap-6">
      {!setup && <Field label="Business name" name="name" defaultValue={business.name} required minLength={2} maxLength={80} />}
      {setup && <input type="hidden" name="name" value={business.name} />}
      <SelectField
        label="Currency"
        name="currency"
        defaultValue={business.currency}
        hint={setup ? undefined : "A new currency is used for new jobs only."}
      >
        {CURRENCIES.map((code) => (
          <option key={code}>{code}</option>
        ))}
      </SelectField>
      <Choices<TaxMode>
        legend="How do you type your prices?"
        value={taxMode}
        onChange={setTaxMode}
        options={[
          { value: "exclusive", label: "Before tax", note: "Tax is added on top" },
          { value: "inclusive", label: "Tax already included", note: "What you type is what they pay" },
          { value: "none", label: "No tax", note: "You don't charge tax" },
        ]}
      />
      {taxMode !== "none" && (
        <div className="grid grid-cols-2 gap-4">
          <Field label="Tax name" name="taxName" defaultValue={business.taxName} required maxLength={20} />
          <Field label="Tax rate, %" name="taxRate" inputMode="decimal" defaultValue={milliToInput(business.taxRateMilliPct)} required />
        </div>
      )}
      <Field
        label="Usual markup on materials, %"
        name="markup"
        inputMode="decimal"
        defaultValue={milliToInput(business.defaultMarkupMilliPct)}
        hint="Used for new saved materials. Clients never see it."
      />
      <Field
        label="Phone number clients can call (optional)"
        name="phone"
        type="tel"
        autoComplete="tel"
        maxLength={30}
        defaultValue={business.phone ?? ""}
      />
      {!setup && (
        <Choices
          legend="Approval links work for"
          value={linkDays}
          onChange={setLinkDays}
          columns
          options={[
            { value: 3, label: "3 days" },
            { value: 14, label: "14 days" },
            { value: 30, label: "30 days" },
          ]}
        />
      )}
      {!setup && <p className="text-sm">Tax changes are used for new extras. Extras you already made keep their tax.</p>}
      {error && <Notice alert>{error}</Notice>}
      <button className="btn btn-main" disabled={state === "busy"}>
        {state === "busy" ? "Saving" : state === "saved" ? "Saved" : setup ? "Save and start" : "Save settings"}
      </button>
    </form>
  );
}
