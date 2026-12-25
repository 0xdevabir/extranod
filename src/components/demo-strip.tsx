/** Says on every screen that the names, prices and signatures are made up. */
export function DemoStrip({ className = "" }: { className?: string }) {
  return <p className={`bg-ink px-5 py-1.5 text-center text-sm text-white print:hidden ${className}`}>Demo. The people and prices are made up.</p>;
}
