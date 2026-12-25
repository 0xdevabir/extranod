import Link from "next/link";
import { Logo } from "@/components/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-md px-5 pt-5 pb-16">
      <Link href="/" className="inline-block py-2 text-ink no-underline">
        <Logo />
      </Link>
      <main className="mt-8">{children}</main>
    </div>
  );
}
