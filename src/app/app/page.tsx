import type { Metadata } from "next";
import { AppClient } from "./app-client";

export const metadata: Metadata = { title: "Extras" };

/** One page for the whole capture path. Its HTML holds no personal data, so it can be kept for use without signal. */
export default function AppPage() {
  return (
    <main className="mx-auto max-w-md px-5 pt-5 pb-16">
      <AppClient />
    </main>
  );
}
