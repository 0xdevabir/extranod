"use client";

import { Logo } from "@/components/logo";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto max-w-xl px-5 py-8">
      <Logo />
      <h1 className="mt-12 text-3xl">This page didn&apos;t load</h1>
      <p className="mt-3">Check your signal and try again. Anything saved on this phone is still here.</p>
      <button className="btn btn-main mt-6" onClick={reset}>
        Try again
      </button>
    </main>
  );
}
