import type { Metadata } from "next";
import { BusinessForm } from "@/components/business-form";
import { Logo } from "@/components/logo";
import { businessView } from "@/server/accounts";
import { requireSession } from "@/server/auth";

export const metadata: Metadata = { title: "Set up prices" };

export default async function SetupPage() {
  const { business } = await requireSession("/app/setup");
  return (
    <main className="mx-auto max-w-md px-5 pt-7 pb-16">
      <Logo />
      <h1 className="mt-8 mb-2 text-3xl">How {business.name} charges</h1>
      <p className="mb-6">Set this once. You can change it later in settings.</p>
      <BusinessForm business={businessView(business)} setup />
    </main>
  );
}
