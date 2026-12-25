import Link from "next/link";
import { BackIcon } from "./icons";

export function PageHead({ back, backLabel, title, children }: { back: string; backLabel: string; title: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="mb-6 print:hidden">
      <Link href={back} className="-ml-2 inline-flex min-h-14 items-center gap-1 pr-3 font-bold">
        <BackIcon /> {backLabel}
      </Link>
      <h1 className="mt-1 text-3xl break-words">{title}</h1>
      {children}
    </header>
  );
}
