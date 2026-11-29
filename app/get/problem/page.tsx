import type { Metadata } from "next";
import { AD_ROBOTS, AdHeadline, AdSectionTitle, AdShell, InstallCta, adContext, type AdParams } from "@/components/marketing/ad-page";

/** Ad landing page that names the pain first, then answers each one. For ads built around "sound familiar?". */
export const metadata: Metadata = {
  title: "Stop retyping your resume into every application · Unnepo",
  description: "Unnepo fills job applications from your resume, writes the cover letter, tracks every job and finds who to follow up with. Free for students.",
  robots: AD_ROBOTS,
};

/** Each pain, and what Unnepo does about it. */
const PAIRS: Array<{ problem: string; solution: string }> = [
  { problem: "You retype the same resume into every Workday form.", solution: "Press Fill and it's typed in from your resume, on Workday, Greenhouse, Lever and more." },
  { problem: "Every job wants a cover letter you don't have time to write.", solution: "A short cover letter for that job, written from your real experience. Edit it or send it." },
  { problem: "You apply, then hear nothing back.", solution: "It finds a recruiter or someone on the team and drafts a short note to follow up." },
  { problem: "You've lost track of where you applied.", solution: "Every application lands in one tracker the moment you submit it." },
];

export default async function ProblemPage({ searchParams }: { searchParams: AdParams }) {
  const { view, source, unsubscribed } = await adContext(searchParams, "get-problem");

  return (
    <AdShell unsubscribed={unsubscribed}>
      <main className="flex flex-col gap-14 pb-16 pt-2 sm:gap-20 sm:pt-8">
        <section className="flex max-w-[760px] flex-col items-start gap-5">
          <p className="m-0 text-[13px] font-semibold uppercase tracking-[0.18em] text-[#F87171]">Sound familiar?</p>
          <AdHeadline>Application #37. Same resume. Typed in again.</AdHeadline>
          <p className="m-0 max-w-[560px] text-[clamp(16px,2vw,19px)] leading-normal text-[#B4B4BC]">
            Applying to jobs is mostly copying and pasting. Unnepo does that part, so you can spend your time on the jobs you actually want.
          </p>
          <InstallCta view={view} source={source} />
        </section>

        <section aria-labelledby="pairs-title" className="flex flex-col gap-6">
          <AdSectionTitle className="sr-only">
            <span id="pairs-title">The problem, and the fix</span>
          </AdSectionTitle>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {PAIRS.map(({ problem, solution }) => (
              <li key={problem} className="grid overflow-hidden rounded-xl border border-[#26262C] sm:grid-cols-2">
                <div className="flex gap-3 bg-[#0C0C0E] p-5 text-[16px] leading-snug text-[#9A9AA3] sm:p-6 sm:text-[17px]">
                  <span aria-hidden className="mt-[1px] font-bold text-[#F87171]">✕</span>
                  <span><span className="sr-only">Problem: </span>{problem}</span>
                </div>
                <div className="flex gap-3 border-t border-[#26262C] bg-[#3D8BFF]/[0.07] p-5 text-[16px] font-semibold leading-snug text-[#F7F7F8] sm:border-l sm:border-t-0 sm:p-6 sm:text-[17px]">
                  <span aria-hidden className="mt-[1px] text-[#4ADE80]">✓</span>
                  <span><span className="sr-only">With Unnepo: </span>{solution}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="flex flex-col items-center gap-5 rounded-2xl border border-[#26262C] bg-[#111114] px-5 py-10 text-center sm:py-14">
          <AdSectionTitle>Apply in 1 minute, not 25.</AdSectionTitle>
          <p className="m-0 max-w-[480px] text-[15px] leading-relaxed text-[#B4B4BC]">It stops at Submit, so you read every application before it goes. Autofill and tracking are free, for good.</p>
          <InstallCta view={view} source={source} center />
        </section>
      </main>
    </AdShell>
  );
}
