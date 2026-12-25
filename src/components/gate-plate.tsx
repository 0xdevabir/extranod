import type { Gate } from "@/lib/gate";

const OctagonIcon = ({ size }: { size: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} className="shrink-0" fill="currentColor" aria-hidden="true">
    <path d="M7.4 1h9.2L23 7.4v9.2L16.6 23H7.4L1 16.6V7.4z" />
    <path d="M6 10h12v4H6z" fill="var(--color-stop)" />
  </svg>
);
const TickIcon = ({ size }: { size: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} className="shrink-0" fill="currentColor" aria-hidden="true">
    <path d="M1 1h22v22H1z" />
    <path d="m5.5 12.5 4.5 4.5 8.5-10" fill="none" stroke="var(--color-go)" strokeWidth="3.5" />
  </svg>
);

/** The work gate: a site safety sign. The colour never carries the meaning alone; the word and the shape say it too. */
export function GatePlate({ gate, small = false }: { gate: Gate; small?: boolean }) {
  const go = gate.state === "go";
  const Icon = go ? TickIcon : OctagonIcon;
  const long = gate.word.length > 5;
  return (
    <div className={`plate ${go ? "plate-go" : "plate-stop"} ${small ? "plate-small" : ""}`} data-gate={gate.state}>
      <div className={`plate-face ${gate.state === "risk" ? "plate-risk" : ""}`}>
        <Icon size={small ? 26 : 52} />
        <p className={small ? "text-xl" : long ? "text-3xl" : "text-4xl"}>
          {gate.word}
          <span className={small ? "" : "block text-2xl"}>
            {small && ", "}
            {gate.phrase}
          </span>
        </p>
      </div>
      <p className="plate-detail">{gate.detail}</p>
    </div>
  );
}
