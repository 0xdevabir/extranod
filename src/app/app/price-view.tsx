"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BackIcon, ChevronIcon, LinkIcon, PenIcon, PlusIcon } from "@/components/icons";
import { Notice } from "@/components/notice";
import { shareLink } from "@/components/share-link";
import { Choices, Field } from "@/components/ui/field";
import { Stepper } from "@/components/ui/stepper";
import { ApiError, callApi } from "@/lib/api-client";
import { daysText, MAX_DAYS, MAX_LINES, notReady, priceOf, taxLabel, titleOf, type DraftContent, type DraftLine } from "@/lib/draft";
import { newId } from "@/lib/id";
import { shareText } from "@/lib/link-note";
import { formatMoney } from "@/lib/money";
import type { LocalDraft } from "@/lib/offline/db";
import { discardDraft, moneyForJob, refresh, sendLink, updateDraft, useApp } from "@/lib/offline/store";
import { REASONS, type Reason } from "@/lib/types";
import { go } from "@/lib/use-view";
import type { JobView } from "@/server/jobs";
import type { SavedItem } from "@/server/saved-items";
import { LineCard } from "./line-card";
import { PhotoStrip } from "./photo-strip";

const isBlank = (line: DraftLine) => !line.description.trim() && line.unitMinor === null;
const isFrom = (line: DraftLine, item: SavedItem) =>
  line.description === item.name && line.unitMinor === item.unitPriceMinor && line.unit === item.unit;

const lineFrom = (item: SavedItem): DraftLine => ({
  id: newId(),
  description: item.name,
  unit: item.unit,
  qtyMilli: 1000,
  unitMinor: item.unitPriceMinor,
  markupMilliPct: item.markupMilliPct,
  taxable: item.taxable,
});
const blankLine = (): DraftLine => ({ id: newId(), description: "", unit: "", qtyMilli: 1000, unitMinor: null, markupMilliPct: 0, taxable: true });

/** Fills an empty line, swaps a single quick price picked by mistake, or adds a line. Typed prices are never replaced. */
function pick(lines: DraftLine[], item: SavedItem, items: SavedItem[]): DraftLine[] {
  const next = lineFrom(item);
  const blank = lines.findIndex(isBlank);
  if (blank >= 0) return lines.map((line, i) => (i === blank ? next : line));
  if (lines.length === 1 && items.some((other) => isFrom(lines[0]!, other))) return [next];
  return lines.length < MAX_LINES ? [...lines, next] : lines;
}

export function PriceView({ draft, job }: { draft: LocalDraft; job: JobView | null }) {
  const { boot, reachable } = useApp();
  const router = useRouter();
  const { content } = draft;
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const sent = useRef(false);
  // Once it is sent the draft is finished here, but only drop it after this screen has gone.
  useEffect(
    () => () => {
      if (sent.current) void refresh();
    },
    [],
  );
  const [asked, setAsked] = useState(false);
  const stopped = asked ? notReady(content, draft.jobId) : null;
  const [details, setDetails] = useState(content.description);
  const money = content.money;
  const price = priceOf(content);
  const change = (fn: (content: DraftContent) => DraftContent) => void updateDraft(draft.id, fn);
  const setLines = (fn: (lines: DraftLine[]) => DraftLine[]) => change((c) => ({ ...c, lines: fn(c.lines) }));

  // The order is fixed while this screen is open, so buttons don't move under a thumb.
  const all = (boot?.savedItems ?? []).filter((item) => item.currency === money?.currency);
  const [order] = useState(() => all.map((item) => item.id));
  const place = (item: SavedItem) => (order.includes(item.id) ? order.indexOf(item.id) : order.length);
  const items = [...all].sort((a, b) => place(a) - place(b));

  // Photographed before the settings had ever loaded on this phone.
  const needsMoney = !money && !!boot;
  useEffect(() => {
    if (needsMoney) void updateDraft(draft.id, (c) => (c.money ? c : { ...c, money: moneyForJob(draft.jobId) }));
  }, [needsMoney, draft.id, draft.jobId]);

  async function send() {
    if (notReady(content, draft.jobId)) return setAsked(true);
    setSending(true);
    setSendError(null);
    try {
      const url = await sendLink(draft.id);
      sent.current = true;
      await shareLink({ title: "Extra work to approve", text: shareText(boot!.business.name, job!.name), url });
      router.push(`/app/extras/${draft.id}?new=1`);
    } catch (error) {
      setSendError(error instanceof ApiError ? error.message : "That didn't work. Nothing was sent. Try again.");
      setSending(false);
    }
  }

  return (
    <div className="pb-48">
      <button className="-ml-2 inline-flex min-h-14 items-center gap-1 pr-3 font-bold text-chalk underline" onClick={() => go("home")}>
        <BackIcon /> Extras
      </button>
      <button
        className="mb-4 flex min-h-14 w-full items-center justify-between gap-2 border-y border-kerb text-left"
        onClick={() => go("jobs", draft.id)}
      >
        <span className="min-w-0 truncate">
          Job: <strong>{job?.name ?? "choose one"}</strong>
        </span>
        <ChevronIcon />
      </button>
      <PhotoStrip draft={draft} />

      {!money ? (
        <div className="mt-6">
          <Notice>
            Prices need your currency and tax settings, and this phone hasn&apos;t loaded them yet. The photo is safe. Add the price when
            you have signal.
          </Notice>
        </div>
      ) : (
        <>
          <section className="mt-6">
            <h2 className="mb-2 text-xl">Quick prices</h2>
            <div className="grid grid-cols-2 gap-2">
              {items.map((item) => (
                <button
                  key={item.id}
                  className="flex min-h-20 flex-col items-start justify-between gap-1 rounded border-2 border-slab bg-white px-3 py-2 text-left aria-pressed:border-ink aria-pressed:shadow-[inset_6px_0_0_var(--color-tape)]"
                  aria-pressed={content.lines.some((line) => isFrom(line, item))}
                  onClick={() => {
                    setLines((lines) => pick(lines, item, items));
                    callApi(`/api/saved-items/${item.id}`, { method: "PATCH", body: { used: true } }).catch(() => {});
                  }}
                >
                  <span className="line-clamp-3 leading-tight font-bold break-words">{item.name}</span>
                  <span className="figures text-lg">
                    {formatMoney(item.unitPriceMinor, item.currency)}
                    {item.unit !== "each" && ` / ${item.unit}`}
                  </span>
                </button>
              ))}
              <button
                className={`btn min-h-20 ${items.length ? "" : "col-span-2"}`}
                disabled={content.lines.length >= MAX_LINES}
                onClick={() => setLines((lines) => (lines.some(isBlank) ? lines : [...lines, blankLine()]))}
              >
                <PlusIcon /> Custom price
              </button>
            </div>
            {!items.length && (
              <p className="mt-2">
                Prices you use often can be one tap. <Link href="/app/prices">Set up quick prices</Link>
              </p>
            )}
          </section>

          {content.lines.length > 0 && (
            <section className="mt-6">
              <h2 className="mb-2 text-xl">This extra</h2>
              <ul className="grid gap-2">
                {content.lines.map((line, i) => (
                  <LineCard
                    key={line.id}
                    line={line}
                    amountMinor={price?.amounts[i] ?? 0}
                    money={money}
                    only={content.lines.length === 1}
                    canSave={
                      !!line.description.trim() &&
                      (line.unitMinor ?? 0) > 0 &&
                      line.markupMilliPct !== null &&
                      !items.some((item) => isFrom(line, item))
                    }
                    onChange={(part) => setLines((lines) => lines.map((l) => (l.id === line.id ? { ...l, ...part } : l)))}
                    onRemove={() => setLines((lines) => lines.filter((l) => l.id !== line.id))}
                  />
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      <details className="group mt-6 border-y border-kerb">
        <summary className="flex min-h-16 list-none items-center justify-between py-2 font-bold [&::-webkit-details-marker]:hidden">
          <span>
            Days, reason and details
            <span className="block text-base font-normal">
              {content.addedDays ? `${daysText(content.addedDays)} ${content.addedDays > 0 ? "added" : "saved"}` : "No added days"},{" "}
              {REASONS[content.reason].toLowerCase()}
            </span>
          </span>
          <ChevronIcon className="group-open:rotate-180" />
        </summary>
        <div className="grid gap-6 pt-2 pb-6">
          <div>
            <p className="mb-1.5 font-bold">Days this adds to the job</p>
            <Stepper
              label="Added days"
              text={`${content.addedDays}`.replace("-", "\u2212")}
              lessDisabled={content.addedDays <= -MAX_DAYS}
              moreDisabled={content.addedDays >= MAX_DAYS}
              onLess={() => change((c) => ({ ...c, addedDays: Math.max(-MAX_DAYS, c.addedDays - 1) }))}
              onMore={() => change((c) => ({ ...c, addedDays: Math.min(MAX_DAYS, c.addedDays + 1) }))}
            />
          </div>
          <Choices<Reason>
            legend="Why"
            value={content.reason}
            onChange={(reason) => change((c) => ({ ...c, reason }))}
            options={(Object.keys(REASONS) as Reason[]).map((value) => ({ value, label: REASONS[value] }))}
          />
          <Field
            label="What the client reads (optional)"
            hint="Left empty, they read the names of the lines."
            value={details}
            maxLength={500}
            placeholder={titleOf({ ...content, description: "" }) || undefined}
            onChange={(event) => {
              const text = event.target.value;
              setDetails(text);
              change((c) => ({ ...c, description: text }));
            }}
          />
        </div>
      </details>

      <button
        className="btn btn-quiet mt-4 w-full"
        onClick={() => void discardDraft(draft.id).then(() => go("home", null, { replace: true }))}
      >
        Delete this draft
      </button>

      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-kerb bg-white px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto max-w-[25.5rem]">
          <p className="mb-2 flex items-baseline justify-between gap-3" aria-live="polite">
            <span>
              Total
              {money && money.taxMode !== "none" && <span className="block text-sm">with {taxLabel(money)}</span>}
            </span>
            <span className="figures text-3xl">{money && price ? formatMoney(price.totalMinor, money.currency) : "None yet"}</span>
          </p>
          {(stopped || (reachable && sendError)) && (
            <p className="mb-2 font-bold" role="alert">
              {stopped ?? sendError}
            </p>
          )}
          {!reachable && <p className="mb-2 text-sm">Send link needs signal. You can still get a signature on this phone.</p>}
          <div className="grid grid-cols-[3fr_2fr] gap-2">
            <button
              className="btn btn-main px-2"
              disabled={sending}
              onClick={() => {
                if (notReady(content, draft.jobId)) setAsked(true);
                else go("sign", draft.id);
              }}
            >
              <PenIcon /> Get signature
            </button>
            <button className="btn px-2" disabled={sending} onClick={() => void send()}>
              <LinkIcon /> {sending ? "Saving" : "Send link"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
