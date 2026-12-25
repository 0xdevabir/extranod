"use client";

import { useState } from "react";
import { Check } from "@/components/ui/check";
import { Field } from "@/components/ui/field";
import { NumberField } from "@/components/ui/number-field";
import { Stepper } from "@/components/ui/stepper";
import { ApiError, callApi } from "@/lib/api-client";
import { quantityText, taxLabel, type DraftLine, type MoneySettings } from "@/lib/draft";
import { newId } from "@/lib/id";
import { decimalsOf, formatMilli, formatMoney, milliToInput, parseMoney, parsePercent, parseQuantity, toInput } from "@/lib/money";
import { refresh } from "@/lib/offline/store";

const WHOLE = 1000;

export function LineCard({
  line,
  amountMinor,
  money,
  only,
  canSave,
  onChange,
  onRemove,
}: {
  line: DraftLine;
  amountMinor: number;
  money: MoneySettings;
  only: boolean;
  /** Offer "Save as quick price": the price isn't one of them yet. */
  canSave: boolean;
  onChange: (change: Partial<DraftLine>) => void;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState(line.unitMinor === null || !line.description);
  const [credit, setCredit] = useState((line.unitMinor ?? 0) < 0);
  const [saved, setSaved] = useState<string | null>(null);
  const qty = line.qtyMilli ?? WHOLE;
  const amountOf = quantityText({ qtyMilli: qty, unit: line.unit });

  async function saveItem() {
    setSaved("Saving");
    try {
      const { description, unit, unitMinor, markupMilliPct, taxable } = line;
      await callApi("/api/saved-items", {
        body: {
          id: newId(), name: description.slice(0, 120), unit: unit || "each", unitPriceMinor: unitMinor, kind: "item", markupMilliPct, taxable,
          currency: money.currency,
        },
      });
      await refresh();
      setSaved("Saved as a quick price.");
    } catch (error) {
      setSaved(error instanceof ApiError && !error.offline ? error.message : "Needs signal. Try again when you have it.");
    }
  }

  return (
    <li className="panel p-4">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 text-lg leading-snug font-bold break-words">
          {line.description || "Custom price"}
          {amountOf && <span className="block text-base font-normal">{amountOf}</span>}
        </p>
        <span className="figures text-xl">{formatMoney(amountMinor, money.currency)}</span>
      </div>

      {open ? (
        <div className="mt-3 grid gap-4">
          <Field
            label="What is it?"
            defaultValue={line.description}
            maxLength={500}
            autoFocus={!line.description}
            placeholder="Move the sink outlet 40 cm"
            onChange={(event) => onChange({ description: event.target.value })}
          />
          <NumberField
            label={`${credit ? "Credit" : "Price"} for one (${money.currency})`}
            value={line.unitMinor === null ? null : Math.abs(line.unitMinor)}
            parse={(text) => parseMoney(text, money.currency)}
            format={(value) => toInput(value, decimalsOf(money.currency))}
            onChange={(value) => onChange({ unitMinor: value === null ? null : credit && value ? -value : value })}
          />
          <div className="grid grid-cols-2 gap-3">
            <NumberField label="Quantity" value={line.qtyMilli} parse={parseQuantity} format={milliToInput} onChange={(qtyMilli) => onChange({ qtyMilli })} />
            <Field label="Unit" defaultValue={line.unit} maxLength={12} placeholder="each" onChange={(event) => onChange({ unit: event.target.value })} />
          </div>
          <NumberField
            label="Markup %"
            hint="Only you see this. The client sees the price with markup already in it."
            value={line.markupMilliPct}
            parse={(text) => (text.trim() ? parsePercent(text, 500) : { ok: true, value: 0 })}
            format={(value) => (value ? milliToInput(value) : "")}
            placeholder="0"
            onChange={(markupMilliPct) => onChange({ markupMilliPct })}
          />
          <div className="grid gap-1">
            {money.taxMode !== "none" && (
              <Check checked={line.taxable} onChange={(taxable) => onChange({ taxable })}>
                {taxLabel(money)} applies
              </Check>
            )}
            <Check
              checked={credit}
              onChange={(next) => {
                setCredit(next);
                if (line.unitMinor) onChange({ unitMinor: next ? -Math.abs(line.unitMinor) : Math.abs(line.unitMinor) });
              }}
            >
              This is a credit. It lowers the price.
            </Check>
          </div>
          {canSave && !saved && (
            <button type="button" className="btn" onClick={() => void saveItem()}>
              Save as quick price
            </button>
          )}
          {saved && <p aria-live="polite">{saved}</p>}
          <button type="button" className="btn btn-quiet" onClick={onRemove}>
            {only ? "Clear this price" : "Remove this line"}
          </button>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <Stepper
            label="Quantity"
            text={formatMilli(qty)}
            lessDisabled={qty <= WHOLE}
            onLess={() => onChange({ qtyMilli: Math.max(WHOLE, qty - WHOLE) })}
            onMore={() => onChange({ qtyMilli: qty + WHOLE })}
          />
          <button type="button" className="btn btn-quiet px-2" onClick={() => setOpen(true)}>
            Change
          </button>
        </div>
      )}
      {!open && !!line.markupMilliPct && (
        <p className="mt-2 text-sm">
          Only you see this: {formatMoney(line.unitMinor ?? 0, money.currency)} plus {formatMilli(line.markupMilliPct)}% markup.
        </p>
      )}
    </li>
  );
}
