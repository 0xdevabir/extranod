import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { currentSession } from "@/server/page";
import { DemoStrip } from "@/components/demo-strip";
import { AppError } from "@/server/errors";
import { clientPage, openLink } from "@/server/links";
import { hitByIp } from "@/server/rate-limit";
import { ClientPage } from "./client-page";

type Props = { params: Promise<{ token: string }> };
const open = cache((token: string) => openLink(token));

/** What a message app may show as a preview: who it is from, and nothing about the job or the price. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const opened = open((await params).token);
  const page = opened.state === "live" ? clientPage(opened) : null;
  const from = page?.record.businessName ?? (opened.state === "off" ? opened.businessName : null);
  return { title: { absolute: from ? `${page?.decision ? "Your copy" : "Approval request"} from ${from}` : "ExtraNod" }, description: null, robots: { index: false, follow: false } };
}

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-md px-5 py-12">
      <h1 className="text-3xl">{title}</h1>
      <p className="mt-3">{children}</p>
    </main>
  );
}

export default async function LinkPage({ params }: Props) {
  const { token } = await params;
  try {
    hitByIp("linkView", await headers());
  } catch (error) {
    if (error instanceof AppError) return <Message title="Too many tries">Wait a minute, then open the link again.</Message>;
    throw error;
  }
  const opened = open(token);
  if (opened.state === "unknown") notFound();
  if (opened.state === "off") return <Message title="This link no longer works">Ask {opened.businessName} for a new one.</Message>;

  const session = await currentSession();
  const { record, ...rest } = clientPage(opened, session?.businessId ?? null);
  const { photos } = record;
  return (
    <>
      {rest.isDemo && <DemoStrip />}
      <main className="mx-auto max-w-md px-5 pt-6 pb-16 sm:max-w-xl print:max-w-none print:p-0">
        <ClientPage token={token} shown={record} photos={photos.map(({ position }) => `/a/${token}/photos/${position}`)} {...rest} />
      </main>
    </>
  );
}
