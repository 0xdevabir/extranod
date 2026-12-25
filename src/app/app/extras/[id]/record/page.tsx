import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Docket } from "@/components/docket";
import { PageHead } from "@/components/page-head";
import { PrintButton } from "@/components/print-button";
import { requireSession } from "@/server/auth";
import { orNotFound } from "@/server/page";
import { recordPage } from "@/server/record-page";
import { CheckRecord } from "./check-record";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ v?: string }> };

const open = cache(async (id: string, v: string | undefined) => {
  const session = await requireSession(`/app/extras/${id}/record${v ? `?v=${encodeURIComponent(v)}` : ""}`);
  if (v !== undefined && !/^[1-9]\d{0,5}$/.test(v)) notFound();
  return { ...orNotFound(() => recordPage(session.businessId, id, v ? Number(v) : undefined)), isDemo: session.business.isDemo };
});

/** Browsers offer the title as the name of the saved PDF. */
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { record } = await open((await params).id, (await searchParams).v);
  return { title: { absolute: `${record.jobName}, extra ${record.extraNumber}, version ${record.versionNumber}` } };
}

export default async function RecordPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { record, decision, photoIds, replacedBy, isDemo } = await open(id, (await searchParams).v);
  return (
    <main className="mx-auto max-w-3xl px-5 pt-3 pb-16 print:max-w-none print:p-0">
      <PageHead back={`/app/extras/${id}`} backLabel="Back to the extra" title="Record" />
      <Docket record={record} decision={decision} photos={photoIds.map((photo) => `/api/photos/${photo}`)} replacedBy={replacedBy} demo={isDemo} />
      <div className="mt-8 grid gap-6 print:hidden">
        <PrintButton main />
        <CheckRecord id={id} />
      </div>
    </main>
  );
}
