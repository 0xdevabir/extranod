/** Says on every screen that the names, prices and signatures are made up. */
export function DemoStrip({ className = "" }: { className?: string }) {
  return <p className={`bg-ink px-5 py-1.5 text-center text-sm text-white print:hidden ${className}`}>Demo. The people and prices are made up.</p>;
}

/** Small pictures cut off the label drawn on a demo photo, so they carry their own. Goes in a `relative` box. */
export function DemoTag({ children = "Demo" }: { children?: string }) {
  return <span className="absolute inset-x-0 bottom-0 bg-ink text-center text-sm leading-tight font-bold text-white">{children}</span>;
}
