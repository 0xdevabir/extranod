import type { Metadata } from "next";
import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { TrySigning } from "@/components/try-signing";
import job from "./shots/job.webp";
import price from "./shots/price.webp";
import record from "./shots/record.webp";
import sign from "./shots/sign.webp";

export const metadata: Metadata = { title: { absolute: "ExtraNod: get extra work signed before it starts" } };

const STEPS: { title: string; text: string; shot: StaticImageData; alt: string }[] = [
  {
    title: "Photograph it",
    text: "Point the phone at the problem, then tap one of your quick prices. Tax and markup are worked out for you, and the client never sees your cost or markup.",
    shot: price,
    alt: "Demo screen: a photo of a shower drain, quick prices, and a total of EUR 115.09 above the Get signature button",
  },
  {
    title: "Hand the phone over",
    text: "The client sees the photo, the price, the added days and the new job total, then signs with a finger. Not on site? Send a private link, and they can ask a question, sign or say no on their own phone.",
    shot: sign,
    alt: "Demo screen: the client's view with the total, their name, their signature and an Approve EUR 115.09 button",
  },
  {
    title: "Look at the sign",
    text: "Every extra carries a red STOP or a green GO, so nobody has to guess. The job total only counts what has been signed, and shows what you haven't billed yet.",
    shot: job,
    alt: "Demo screen: extras on a bathroom job, one with a green GO for version 1 only, one with a red STOP and one started at own risk",
  },
];

const FACTS: [string, string][] = [
  ["No signal in the basement", "Photos, prices and signatures are kept on the phone and sent when signal returns. Sending a link needs signal."],
  ["The client changes their mind", "A change becomes a new version. The one they signed stays in force until they sign the next."],
  ["You have to start anyway", "Record who decided to start without approval. The extra stays red and out of the job total."],
  ["The final bill", "Print one page per extra, or a summary of the whole job, on A4 or US Letter."],
];

function Shot({ shot, alt, className = "" }: { shot: StaticImageData; alt: string; className?: string }) {
  return (
    <figure className={className}>
      <Image src={shot} alt={alt} sizes="(min-width: 64rem) 28rem, 90vw" className="h-auto w-full rounded border-[3px] border-ink bg-white" />
      <figcaption className="mt-2 text-sm text-slab">Demo</figcaption>
    </figure>
  );
}

export default function Home() {
  return (
    <>
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3">
        <Logo />
        <Link href="/login" className="inline-flex min-h-12 items-center font-bold">
          Sign in
        </Link>
      </header>

      <main>
        <div className="mx-auto grid max-w-6xl items-center gap-x-16 gap-y-10 px-5 pt-6 pb-16 lg:grid-cols-[1.1fr_1fr] lg:pt-12 lg:pb-24">
          <div>
            <h1 className="text-[clamp(2.75rem,1.6rem+4.6vw,5rem)] leading-[0.95]">Get the nod before you pick up a tool</h1>
            <p className="mt-6 max-w-xl text-lg">
              &ldquo;While you&apos;re here, could you move the drain?&rdquo; ExtraNod turns that into a photo, a price and a signature while
              you are both still looking at it.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
              <Link href="/register" className="btn btn-main px-7">
                Create an account
              </Link>
              <p>Free while early. No card needed.</p>
            </div>
          </div>
          <TrySigning />
        </div>

        <section className="bg-white py-16 lg:py-24">
          <div className="mx-auto max-w-6xl px-5">
            <h2 className="max-w-2xl text-3xl lg:text-4xl">From &ldquo;could you just&rdquo; to signed, standing in the bathroom</h2>
            <p className="mt-4">These are real screens from the app, filled with demo data.</p>
            <ol className="mt-12 grid gap-x-10 gap-y-14 lg:grid-cols-3 lg:gap-y-0">
              {STEPS.map(({ title, text, shot, alt }, i) => (
                <li key={title} className="mx-auto w-full max-w-sm lg:row-span-3 lg:grid lg:max-w-none lg:grid-rows-subgrid">
                  <h3 className="flex items-baseline gap-3 text-2xl">
                    <span className="figures text-slab">{i + 1}</span> {title}
                  </h3>
                  <p className="mt-3 mb-6">{text}</p>
                  <Shot shot={shot} alt={alt} />
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl items-start gap-x-16 gap-y-12 px-5 py-16 lg:grid-cols-[1fr_1.2fr] lg:py-24">
          <Shot shot={record} alt="Demo record: extra 1, version 1, with the photo, price, signature, times and fingerprint" className="mx-auto w-full max-w-sm lg:max-w-none" />
          <div>
            <h2 className="text-3xl lg:text-4xl">A record you can both keep</h2>
            <p className="mt-5">
              Once the client answers, that version can&apos;t be edited in the app. You each get the same page: the photo, the price, the name, the
              signature and the time.
            </p>
            <p className="mt-4">
              Every record has a fingerprint made from its contents, and a button that works it out again. If your copy and theirs have the same
              fingerprint, they are the same record.
            </p>
            <div className="notice notice-info mt-6">
              <p>
                ExtraNod keeps a clear signed record. It doesn&apos;t give legal advice, and rules on signatures and contracts vary by place, so check
                what applies to you.
              </p>
            </div>
            <dl className="mt-10 border-t border-kerb">
              {FACTS.map(([when, what]) => (
                <div key={when} className="border-b border-kerb py-4">
                  <dt className="sign text-xl">{when}</dt>
                  <dd className="mt-1">{what}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="bg-ink py-16 text-white lg:py-20">
          <div className="mx-auto grid max-w-6xl items-end gap-x-16 gap-y-8 px-5 lg:grid-cols-[1.1fr_1fr]">
            <div>
              <h2 className="text-3xl lg:text-4xl">Free while early</h2>
              <p className="mt-5 max-w-xl text-lg">
                ExtraNod is new, and it takes no payments today. The planned price is $19 a month for unlimited jobs. It is built for renovation and
                trade businesses of 1 to 10 people who work directly for homeowners.
              </p>
            </div>
            <div className="lg:justify-self-end">
              <Link href="/register" className="btn btn-main w-full px-7 focus-visible:outline-white sm:w-auto">
                Create an account
              </Link>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
