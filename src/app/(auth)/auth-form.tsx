"use client";

import Link from "next/link";
import { useState } from "react";
import { Notice } from "@/components/notice";
import { Field } from "@/components/ui/field";
import { ApiError, callApi } from "@/lib/api-client";
import { rememberUser } from "@/lib/who";

const REGION_CURRENCY: Record<string, string> = {
  US: "USD", GB: "GBP", CA: "CAD", AU: "AUD", NZ: "NZD", IN: "INR", BD: "BDT", PK: "PKR", LK: "LKR", JP: "JPY", CH: "CHF", SE: "SEK",
  NO: "NOK", DK: "DKK", PL: "PLN", CZ: "CZK", ZA: "ZAR", KE: "KES", NG: "NGN", SG: "SGD", MY: "MYR", AE: "AED", KW: "KWD", MX: "MXN", BR: "BRL",
};

export function AuthForm({ mode, next }: { mode: "login" | "register"; next: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isNew = mode === "register";

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const { userId } = await callApi<{ userId: string }>(`/api/auth/${mode}`, {
        body: {
          email: form.get("email"),
          password: form.get("password"),
          ...(isNew && {
            businessName: form.get("businessName"),
            currency: REGION_CURRENCY[new Intl.Locale(navigator.language).region ?? ""],
          }),
        },
      });
      rememberUser(userId);
      // A full load, so nothing from another account stays in memory.
      window.location.assign(isNew ? "/app/setup" : next);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That didn't work. Try again.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-5">
      {isNew && <Field label="Business name" name="businessName" autoComplete="organization" required minLength={2} maxLength={80} />}
      <Field label="Email" name="email" type="email" autoComplete="email" inputMode="email" required maxLength={200} />
      <Field
        label="Password"
        name="password"
        type="password"
        autoComplete={isNew ? "new-password" : "current-password"}
        required
        minLength={isNew ? 10 : undefined}
        maxLength={200}
        hint={isNew ? "10 characters or more. There is no reset by email, so keep it somewhere safe." : undefined}
      />
      {error && <Notice alert>{error}</Notice>}
      <button className="btn btn-main" disabled={busy}>
        {busy ? (isNew ? "Making your account" : "Signing in") : isNew ? "Make an account" : "Sign in"}
      </button>
      <p>
        {isNew ? "Already have an account? " : "New here? "}
        <Link href={isNew ? "/login" : "/register"} className="inline-block py-3">
          {isNew ? "Sign in" : "Make an account"}
        </Link>
      </p>
    </form>
  );
}
