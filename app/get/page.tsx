import type { Metadata } from "next";
import { AD_ROBOTS, AdHeadline, AdShell, InstallCta, adContext, type AdParams } from "@/components/marketing/ad-page";
import { DemoAnimation } from "@/components/marketing/demo-animation";

/**
 * The landing page for Instagram ads. Ad traffic is mostly phones, where the extension can't be installed, so a phone
 * (or Safari/Firefox on a computer) gets an email field that sends the install link; Chrome on a computer gets one
 * Add to Chrome button. Which one is decided on the server from the User-Agent, so nothing swaps after load.
 * `?view=email` or `?view=chrome` forces one, for checking both. Kept out of search: it's for ads, not discovery.
 * Variants for other ads: /get/simple, /get/problem, /get/features, /get/proof.
 */
export const metadata: Metadata = {
  title: "Apply to jobs in 1 minute, not 25 · Unnepo",
  description: "Unnepo is a free Chrome extension that fills job applications from your resume, writes the cover letter and finds who to follow up with.",
  robots: AD_ROBOTS,
};

const POINTS = [
  "Fills applications from your resume on Workday, Greenhouse, Lever and more",
  "Attaches your resume and portfolio in one click",
  "Writes a cover letter for each job",
  "Finds people at the company to follow up with",
  "Logs every job you apply to in one tracker",
];

export default async function GetPage({ searchParams }: { searchParams: AdParams }) {
  const { view, source, unsubscribed } = await adContext(searchParams, "get");

  return (
    <AdShell unsubscribed={unsubscribed}>
      <main className="flex flex-wrap items-center gap-x-12 gap-y-8 pb-16 pt-2 sm:pt-8">
        <div className="flex min-w-0 flex-[1_1_420px] flex-col items-start gap-5">
          <AdHeadline>Apply to jobs in 1&nbsp;minute, not&nbsp;25.</AdHeadline>
          <p className="m-0 max-w-[520px] text-[clamp(16px,2vw,19px)] leading-normal text-[#B4B4BC]">
            Unnepo is a free Chrome extension for students. Open any application, press Fill, and it&apos;s done from your resume.
          </p>
          <InstallCta view={view} source={source} />
        </div>

        <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-6">
          <DemoAnimation />
          <ul className="m-0 flex list-none flex-col gap-2 p-0 text-[15px] leading-snug text-[#B4B4BC]">
            {POINTS.map((point) => (
              <li key={point} className="flex gap-2.5"><span aria-hidden className="text-[#4ADE80]">✓</span>{point}</li>
            ))}
          </ul>
        </div>
      </main>
    </AdShell>
  );
}
