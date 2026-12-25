import { priceOf, quantityText, taxLabel, titleOf, visibleLines } from "../draft";
import { formatMoney } from "../money";
import { statementFor } from "../record";
import { strokePath } from "../signature";
import type { SignedItem } from "./db";
import { getLocalDb } from "./store";

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

async function dataUrl(bytes: ArrayBuffer, type: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(new Blob([bytes], { type }));
  });
}

/** The way out if the server will not take a signed extra: everything the client saw and signed, in one page that opens anywhere. */
export async function saveAsFile({ body, draft }: SignedItem): Promise<void> {
  const { shown, content, decision, signature } = body;
  const currency = content.money!.currency;
  const lines = visibleLines(draft.content.lines, priceOf(draft.content)!);
  const photos: string[] = [];
  for (const id of draft.content.photoIds) {
    const photo = await getLocalDb().get("photos", id);
    if (photo) photos.push(`<img alt="" style="max-width:100%" src="${await dataUrl(photo.bytes, photo.type)}">`);
  }
  const money = (minor: number) => escape(formatMoney(minor, currency));
  const drawn =
    signature?.kind === "drawn"
      ? `<svg viewBox="0 0 1000 400" width="400" fill="none" stroke="#000" stroke-width="7">${signature.strokes.map((s) => `<path d="${strokePath(s as [number, number][])}"/>`).join("")}</svg>`
      : signature
        ? "<p>Signed by typing their name.</p>"
        : "";
  const html = `<!doctype html><meta charset="utf-8"><title>Signed extra</title><body style="font:17px/1.5 sans-serif;max-width:40em;margin:2em auto;padding:0 1em">
<h1>${escape(titleOf(draft.content))}</h1><p>${escape(shown.businessName)}, ${escape(shown.jobName)}</p>
<ul>${lines.map((l) => `<li>${escape([l.description, quantityText(l)].filter(Boolean).join(", "))}: ${money(l.amountMinor)}</li>`).join("")}</ul>
<p>${draft.content.money!.taxMode === "none" ? "" : `${escape(taxLabel(draft.content.money!))}: ${money(shown.taxMinor)}<br>`}<strong>Total: ${money(shown.totalMinor)}</strong><br>Added days: ${content.addedDays}<br>Job total shown: ${money(shown.jobTotalMinor)}</p>
<p>${escape(statementFor(decision, body.cancels))}${body.declineReason ? ` ${escape(body.declineReason)}` : ""}</p>
<p>${escape(body.signerName)}, ${escape(body.deviceAt)} by this phone's clock</p>${drawn}
<p>Saved from the phone. The server has not stored this answer.</p>${photos.join("")}</body>`;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  link.download = `signed-extra-${body.deviceAt.slice(0, 10)}.html`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
