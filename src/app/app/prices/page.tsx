import type { Metadata } from "next";
import { PageHead } from "@/components/page-head";
import { requireSession } from "@/server/page";
import { listSavedItems } from "@/server/saved-items";
import { PriceList } from "./price-list";

export const metadata: Metadata = { title: "Quick prices" };

export default async function PricesPage() {
  const { businessId, business } = await requireSession("/app/prices");
  return (
    <main className="mx-auto max-w-md px-5 pt-3 pb-16">
      <PageHead back="/app" backLabel="Extras" title="Quick prices">
        <p className="mt-1">One tap on site fills in the name and the price. The ones you use most come first.</p>
      </PageHead>
      <PriceList items={listSavedItems(businessId)} currency={business.currency} defaultMarkupMilliPct={business.defaultMarkupMilliPct} />
    </main>
  );
}
