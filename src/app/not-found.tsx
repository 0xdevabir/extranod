import Link from "next/link";
import { Logo } from "@/components/logo";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-xl px-5 py-8">
      <Logo />
      <h1 className="mt-12 text-3xl">Nothing here</h1>
      <p className="mt-3">The address may be mistyped, or the page belongs to another account.</p>
      <Link href="/" className="btn mt-6">
        Go to the start page
      </Link>
    </main>
  );
}
