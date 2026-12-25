import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";

export const metadata: Metadata = { title: "Extras" };

export default function AppPage() {
  return (
    <main className="mx-auto max-w-md px-5 pt-7">
      <Logo />
      <p className="mt-8">You are set up.</p>
      <Link href="/app/settings" className="btn mt-4">
        Settings
      </Link>
    </main>
  );
}
