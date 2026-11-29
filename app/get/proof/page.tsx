import type { Metadata } from "next";
import Image from "next/image";
import { AD_ROBOTS, AdHeadline, AdSectionTitle, AdShell, InstallCta, adContext, type AdParams } from "@/components/marketing/ad-page";
import { Schools } from "@/components/marketing/schools";
import { CHROME_STORE_URL } from "@/lib/config";

/**
 * Ad landing page that leads with who already uses it: the schools strip, the founder, and the plain promises.
 * Every claim here is true today; there are no made-up quotes or numbers. Add real student quotes here once
 * students have agreed to be named.
 */
export const metadata: Metadata = {
  title: "Used by students from Colby, Penn, Cornell and more · Unnepo",
  description: "Unnepo is a free Chrome extension, built by a college student, that fills job applications and finds who to follow up with.",
  robots: AD_ROBOTS,
};

const SERIF = "font-[family-name:Georgia,'Times_New_Roman',serif]";

/** Promises a student can check for themselves. */
const PROMISES: Array<[string, string]> = [
  ["You press Submit", "It fills the form and stops. Nothing goes out without you reading it."],
  ["Nothing made up", "It only uses what's on your resume. No invented jobs, numbers or skills."],
  ["Free for good", "Autofill and tracking stay free and unlimited. No card to start."],
];

export default async function ProofPage({ searchParams }: { searchParams: AdParams }) {
  const { view, source, unsubscribed } = await adContext(searchParams, "get-proof");

  return (
    <AdShell unsubscribed={unsubscribed}>
      <main className="flex flex-col gap-14 pb-16 pt-2 sm:gap-16 sm:pt-8">
        <section className="flex max-w-[780px] flex-col items-start gap-5">
          <AdHeadline>Students at 12 schools already apply with Unnepo.</AdHeadline>
          <p className="m-0 max-w-[540px] text-[clamp(16px,2vw,19px)] leading-normal text-[#B4B4BC]">
            A free Chrome extension that fills your applications from your resume and finds who to follow up with. Built by a student, for students.
          </p>
          <InstallCta view={view} source={source} />
        </section>

        <div className="pt-4">
          <Schools />
        </div>

        <section aria-labelledby="founder-title" className="grid items-center gap-8 overflow-hidden rounded-2xl border border-[#26262C] bg-[#111114] md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div className="relative aspect-[4/3] w-full md:aspect-auto md:h-full md:min-h-[320px]">
            <Image src="/founders/drew.jpg" alt="Drew Davis, Unnepo's founder" fill sizes="(min-width: 768px) 460px, 100vw" className="object-cover object-[50%_58%]" />
          </div>
          <div className="flex flex-col gap-4 px-6 pb-8 md:py-10 md:pr-10">
            <p className="m-0 text-[12px] font-semibold uppercase tracking-[0.18em] text-[#9A9AA3]">Why it exists</p>
            <h2 id="founder-title" className={`m-0 ${SERIF} text-[clamp(26px,3.2vw,36px)] font-normal leading-[1.15] tracking-[-0.5px]`}>
              &ldquo;I was applying into the void like everyone else. So I built the tool I wanted.&rdquo;
            </h2>
            <p className="m-0 text-[15px] leading-relaxed text-[#B4B4BC]">
              Drew is a student at Colby College, using Unnepo on the same job market you are. If something breaks, you can write to him and he&apos;ll answer.
            </p>
            <p className="m-0 text-sm text-[#9A9AA3]">Drew Davis · Founder</p>
          </div>
        </section>

        <section aria-labelledby="promises-title" className="flex flex-col gap-6">
          <AdSectionTitle><span id="promises-title">What you can count on</span></AdSectionTitle>
          <ul className="m-0 grid list-none gap-3 p-0 md:grid-cols-3">
            {PROMISES.map(([title, body]) => (
              <li key={title} className="flex flex-col gap-2 rounded-xl border border-[#26262C] bg-[#0C0C0E] p-5 sm:p-6">
                <h3 className="m-0 flex items-center gap-2.5 text-[18px] font-semibold tracking-[-0.3px]"><span aria-hidden className="text-[#4ADE80]">✓</span>{title}</h3>
                <p className="m-0 text-[15px] leading-relaxed text-[#B4B4BC]">{body}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="flex flex-col items-center gap-5 px-5 py-6 text-center">
          <AdSectionTitle>Join them. It&apos;s free.</AdSectionTitle>
          <InstallCta view={view} source={source} center />
          <a href={CHROME_STORE_URL} target="_blank" rel="noreferrer" className="text-sm text-[#9A9AA3] underline-offset-4 hover:text-white hover:underline">See Unnepo on the Chrome Web Store</a>
        </section>
      </main>
    </AdShell>
  );
}
