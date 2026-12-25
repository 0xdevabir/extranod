"use client";

import { useRef, useState } from "react";
import { countPoints, MAX_POINTS, MAX_STROKES, strokePath, type Stroke } from "@/lib/signature";

export function SignatureLines({ strokes }: { strokes: Stroke[] }) {
  return (
    <g fill="none" stroke="currentColor" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round">
      {strokes.map((stroke, i) => (
        <path key={i} d={strokePath(stroke)} />
      ))}
    </g>
  );
}

const clamp = (n: number) => Math.min(1000, Math.max(0, Math.round(n)));

/** Signed with a finger, a pen or a mouse. The lines belong to the form, so turning the phone keeps them. */
export function SignaturePad({ strokes, onChange, describedBy }: { strokes: Stroke[]; onChange: (strokes: Stroke[]) => void; describedBy?: string }) {
  const [current, setCurrent] = useState<Stroke | null>(null);
  const line = useRef<Stroke>([]);
  const pen = useRef<number | null>(null);

  function add(event: React.PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const every = event.nativeEvent.getCoalescedEvents?.() ?? [];
    const room = MAX_POINTS - countPoints(strokes);
    for (const { clientX, clientY } of every.length ? every : [event]) {
      const point: [number, number] = [clamp(((clientX - box.left) / box.width) * 1000), clamp(((clientY - box.top) / box.height) * 1000)];
      const last = line.current.at(-1);
      if (last && Math.abs(last[0] - point[0]) + Math.abs(last[1] - point[1]) < 5) continue;
      if (line.current.length < room) line.current.push(point);
    }
    setCurrent([...line.current]);
  }
  function finish(event: React.PointerEvent<SVGSVGElement>) {
    if (pen.current !== event.pointerId) return;
    pen.current = null;
    if (line.current.length) onChange([...strokes, line.current]);
    line.current = [];
    setCurrent(null);
  }

  const all = current ? [...strokes, current] : strokes;
  return (
    <svg
      viewBox="0 0 1000 400"
      className="pad"
      role="img"
      aria-label={all.length ? "Signature box, signed" : "Signature box, empty. Sign with a finger, or choose Type my name instead."}
      aria-describedby={describedBy}
      onPointerDown={(event) => {
        // A resting palm or second finger doesn't draw.
        if (pen.current !== null || strokes.length >= MAX_STROKES || event.button > 0) return;
        pen.current = event.pointerId;
        event.currentTarget.setPointerCapture(event.pointerId);
        line.current = [];
        add(event);
      }}
      onPointerMove={(event) => {
        if (pen.current === event.pointerId) add(event);
      }}
      onPointerUp={finish}
      onPointerCancel={finish}
    >
      <path d="M60 310H940" stroke="var(--color-slab)" strokeWidth="3" strokeDasharray="4 14" strokeLinecap="round" />
      {!all.length && (
        <text x="60" y="280" fontSize="52" fill="var(--color-slab)" fontFamily="var(--font-text)">
          Sign here
        </text>
      )}
      <SignatureLines strokes={all} />
    </svg>
  );
}
