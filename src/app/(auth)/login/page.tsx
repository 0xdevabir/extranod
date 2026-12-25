import type { Metadata } from "next";
import { AuthForm } from "../auth-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  // Only our own pages: "//evil.example" and full addresses are ignored.
  const safe = typeof next === "string" && /^\/app(\/[\w\-/]*)?(\?[\w=&-]*)?$/.test(next) ? next : "/app";
  return (
    <>
      <h1 className="mb-6 text-3xl">Sign in</h1>
      <AuthForm mode="login" next={safe} />
    </>
  );
}
