import Link from "next/link";
import { ChevronIcon } from "@/components/icons";
import type { Row } from "@/lib/offline/merge";
import type { JobView } from "@/server/jobs";

/** What a client did that the contractor hasn't looked at, on any job. */
export function NeedsYou({ rows, jobs }: { rows: Row[]; jobs: JobView[] }) {
  const mine = rows.filter((row) => row.unseenAnswer || row.openQuestions);
  if (!mine.length) return null;
  return (
    <section className="mb-4 rounded border-2 border-ink bg-white" aria-labelledby="needs-you">
      <h2 id="needs-you" className="px-4 pt-3 text-xl">
        Needs you, {mine.length}
      </h2>
      <ul className="divide-y divide-kerb">
        {mine.map((row) => {
          const client = jobs.find((job) => job.id === row.jobId)?.clientName || "Your client";
          // A question is always about the newest version. An answer can be for the one before it.
          const answered = row.openQuestions ? null : row.answered;
          return (
            <li key={row.id}>
              <Link href={`/app/extras/${row.id}`} className="flex min-h-14 items-center justify-between gap-3 px-4 py-2 text-ink no-underline hover:underline">
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {client} {answered ? answered.decision : "asked about"} <strong>{(answered ?? row).title}</strong>
                  {answered && row.latest.number > 1 && `, version ${answered.number}`}
                </span>
                <ChevronIcon className="-rotate-90" />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
