"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Notice } from "@/components/notice";
import { Check } from "@/components/ui/check";
import { Choices, Field } from "@/components/ui/field";
import { ApiError, callApi } from "@/lib/api-client";
import { newId } from "@/lib/id";
import { decimalsOf, formatMilli, formatMoney, milliToInput, parseMoney, parsePercent, toInput } from "@/lib/money";
import type { SavedItem } from "@/server/saved-items";

export function PriceList({ items, currency, defaultMarkupMilliPct }: { items: SavedItem[]; currency: string; defaultMarkupMilliPct: number }) {
  const [open, setOpen] = useState<string | null>(items.length ? null : "new");
  return (
    <>
      {items.length > 0 && (
        <ul className="grid gap-2">
          {items.map((item) =>
            open === item.id ? (
              <li key={item.id} className="panel p-4">
                <ItemForm item={item} currency={item.currency} defaultMarkupMilliPct={defaultMarkupMilliPct} onDone={() => setOpen(null)} />
              </li>
            ) : (
              <li key={item.id}>
                <button
                  className="panel flex min-h-16 w-full items-center justify-between gap-3 px-4 py-3 text-left hover:border-ink"
                  onClick={() => setOpen(item.id)}
                >
                  <span className="min-w-0">
                    <span className="block font-bold break-words">{item.name}</span>
                    {item.markupMilliPct > 0 && <span className="block text-sm">plus {formatMilli(item.markupMilliPct)}% markup</span>}
                  </span>
                  <span className="figures text-lg">
                    {formatMoney(item.unitPriceMinor, item.currency)}
                    {item.unit !== "each" && ` / ${item.unit}`}
                  </span>
                </button>
              </li>
            ),
          )}
        </ul>
      )}
      {open === "new" ? (
        <section className="mt-6">
          <h2 className="mb-3 text-xl">New quick price</h2>
          <ItemForm currency={currency} defaultMarkupMilliPct={defaultMarkupMilliPct} onDone={() => setOpen(null)} />
        </section>
      ) : (
        <button className="btn btn-main mt-5 w-full" onClick={() => setOpen("new")}>
          Add a quick price
        </button>
      )}
    </>
  );
}

const markupText = (milliPct: number) => (milliPct ? milliToInput(milliPct) : "");

function ItemForm({
  item,
  currency,
  defaultMarkupMilliPct,
  onDone,
}: {
  item?: SavedItem;
  currency: string;
  defaultMarkupMilliPct: number;
  onDone: () => void;
}) {
  const router = useRouter();
  const [id] = useState(() => item?.id ?? newId());
  const [kind, setKind] = useState<"labour" | "item">(item?.kind ?? "item");
  const [taxable, setTaxable] = useState(item?.taxable ?? true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(path: string, options: Parameters<typeof callApi>[1]) {
    setBusy(true);
    setError(null);
    try {
      await callApi(path, options);
      router.refresh();
      onDone();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That didn't save. Try again.");
      setBusy(false);
    }
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "");
    const price = parseMoney(text("price"), currency);
    const markup = parsePercent(text("markup") || "0", 500);
    if (!price.ok) return setError(`Price: ${price.error}`);
    if (!markup.ok) return setError(`Markup: ${markup.error}`);
    const unit = text("unit").trim() || (kind === "labour" ? "h" : "each");
    const body = { name: text("name"), unit, unitPriceMinor: price.value, kind, markupMilliPct: markup.value, taxable };
    void (item ? send(`/api/saved-items/${id}`, { method: "PATCH", body }) : send("/api/saved-items", { body: { id, currency, ...body } }));
  }

  const startMarkup = item && item.kind === kind ? item.markupMilliPct : kind === "item" && !item ? defaultMarkupMilliPct : 0;

  return (
    <form onSubmit={submit} className="grid gap-4">
      <Field label="Name the client will read" name="name" defaultValue={item?.name} placeholder="Extra socket, fitted" required maxLength={120} />
      <Choices<"labour" | "item">
        legend="Type"
        columns
        value={kind}
        onChange={setKind}
        options={[
          { value: "item", label: "Item or job" },
          { value: "labour", label: "Labour" },
        ]}
      />
      <div className="grid grid-cols-[2fr_1fr] gap-3">
        <Field
          label={`Price (${currency})`}
          name="price"
          inputMode="decimal"
          autoComplete="off"
          required
          defaultValue={item && toInput(item.unitPriceMinor, decimalsOf(currency))}
        />
        <Field label="For one" name="unit" maxLength={12} defaultValue={item?.unit} placeholder={kind === "labour" ? "h" : "each"} />
      </div>
      <Field
        key={kind}
        label="Markup %"
        name="markup"
        inputMode="decimal"
        autoComplete="off"
        placeholder="0"
        defaultValue={markupText(startMarkup)}
        hint="Only you see this. It is added before the client sees the price."
      />
      <Check checked={taxable} onChange={setTaxable}>
        Tax applies to this
      </Check>
      {error && <Notice alert>{error}</Notice>}
      <button className="btn btn-main" disabled={busy}>
        {item ? "Save changes" : "Add quick price"}
      </button>
      <div className="flex justify-between">
        <button type="button" className="btn btn-quiet" onClick={onDone}>
          Cancel
        </button>
        {item && (
          <button
            type="button"
            className="btn btn-quiet"
            disabled={busy}
            onClick={() => void send(`/api/saved-items/${id}`, { method: "PATCH", body: { archived: true } })}
          >
            Remove
          </button>
        )}
      </div>
    </form>
  );
}
