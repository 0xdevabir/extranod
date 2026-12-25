import type { Metadata } from "next";
import Link from "next/link";
import { BusinessForm } from "@/components/business-form";
import { PageHead } from "@/components/page-head";
import { SignOut } from "@/components/sign-out";
import { businessView } from "@/server/accounts";
import { requireSession } from "@/server/page";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const { business, email } = await requireSession("/app/settings");
  return (
    <main className="mx-auto max-w-md px-5 pt-3 pb-16">
      <PageHead back="/app" backLabel="Extras" title="Settings" />
      <Link href="/app/prices" className="btn mb-8 w-full">
        Quick prices
      </Link>
      <BusinessForm business={businessView(business)} />
      <section className="mt-10 border-t border-kerb pt-6">
        <h2 className="mb-1 text-xl">Account</h2>
        <p className="mb-4 break-words">Signed in as {email}</p>
        <SignOut />
      </section>
    </main>
  );
}
