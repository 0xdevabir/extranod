import type { Metadata } from "next";
import { AuthForm } from "../auth-form";

export const metadata: Metadata = { title: "Make an account" };

export default function RegisterPage() {
  return (
    <>
      <h1 className="mb-2 text-3xl">Make an account</h1>
      <p className="mb-6">Free while ExtraNod is early. No card needed.</p>
      <AuthForm mode="register" next="/app/setup" />
    </>
  );
}
