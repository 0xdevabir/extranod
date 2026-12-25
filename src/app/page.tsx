import { Logo } from "@/components/logo";

export default function Home() {
  return (
    <main className="mx-auto max-w-2xl px-5 py-8">
      <Logo />
      <h1 className="mt-16 text-4xl">Get the nod before you pick up a tool</h1>
      <p className="mt-5 text-lg">
        Photograph the extra, price it, and have the client sign on the spot or from a private link.
      </p>
    </main>
  );
}
