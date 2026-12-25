"use client";

import { useState } from "react";
import { gateFor } from "@/lib/gate";
import { signatureProblem, type Stroke } from "@/lib/signature";
import { GatePlate } from "./gate-plate";
import { SignaturePad } from "./signature-pad";

/** The product in one gesture: the real pad and the real plate, with a made-up extra. Nothing leaves the page. */
export function TrySigning() {
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const signed = strokes.length > 0 && !signatureProblem(strokes);
  return (
    <section aria-label="Try it: sign a demo extra" className="mr-1.5">
      <div aria-live="polite">
        <GatePlate
          gate={gateFor({ latest: { number: 1, status: signed ? "approved" : "sent", cancels: false, totalMinor: 11_509 }, approved: null, ownRisk: null, clientName: "Anna" })}
        />
      </div>
      <div className="sheet mt-5">
        <p className="inline-block border-2 border-ink px-2 text-sm font-bold">Demo</p>
        <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b-[3px] border-ink pb-3">
          <p className="sign text-xl">Move the drain to the middle of the shower</p>
          <p className="figures text-2xl">EUR 115.09</p>
        </div>
        <p className="mt-3 mb-2" id="try-hint">
          {signed ? "Signed. In the app Anna taps Approve, and the work can start." : "Be Anna, the homeowner. Sign with a finger or the mouse."}
        </p>
        <SignaturePad strokes={strokes} onChange={setStrokes} describedBy="try-hint" />
        <div className="mt-1 flex min-h-12 flex-wrap items-center justify-between gap-x-4">
          <p className="text-sm">What you draw stays on this page.</p>
          {strokes.length > 0 && (
            <button type="button" className="min-h-12 font-bold text-chalk underline underline-offset-4" onClick={() => setStrokes([])}>
              Clear
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
