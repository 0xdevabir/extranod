import { MinusIcon, PlusIcon } from "../icons";

/** Minus and plus buttons big enough for a gloved thumb. */
export function Stepper({
  label,
  text,
  onLess,
  onMore,
  lessDisabled = false,
  moreDisabled = false,
}: {
  label: string;
  text: string;
  onLess: () => void;
  onMore: () => void;
  lessDisabled?: boolean;
  moreDisabled?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className="flex items-center gap-1">
      <button type="button" className="btn w-14 shrink-0 px-0" aria-label={`Less: ${label}`} onClick={onLess} disabled={lessDisabled}>
        <MinusIcon />
      </button>
      <span className="figures min-w-16 px-1 text-center text-xl" aria-live="polite">
        {text}
      </span>
      <button type="button" className="btn w-14 shrink-0 px-0" aria-label={`More: ${label}`} onClick={onMore} disabled={moreDisabled}>
        <PlusIcon />
      </button>
    </div>
  );
}
