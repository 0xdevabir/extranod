/** A docket corner with a tick: the extra, nodded through. */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`sign inline-flex items-center gap-2 text-xl ${className}`}>
      <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
        <rect width="32" height="32" rx="5" fill="#FFC61A" />
        <path d="M8 6h12l5 5v15H8z" fill="#14181C" />
        <path d="M20 6v5h5" fill="#FFC61A" stroke="#14181C" strokeWidth="1.5" />
        <path d="m11.5 18 3.4 3.6 6.8-7.4" fill="none" stroke="#FFC61A" strokeWidth="2.8" />
      </svg>
      ExtraNod
    </span>
  );
}
