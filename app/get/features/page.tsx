import type { Metadata } from "next";
import { AD_ROBOTS, AdHeadline, AdSectionTitle, AdShell, InstallCta, adContext, type AdParams } from "@/components/marketing/ad-page";
import { DemoAnimation } from "@/components/marketing/demo-animation";
import { FeatureGrid } from "@/components/marketing/feature-grid";

/** Ad landing page that walks through what Unnepo does, one card per feature. For ads that show off a feature. */
export const metadata: Metadata = {
  title: "Everything you need to apply, in one extension · Unnepo",
  description: "Autofill, cover letters, a job tracker and people to follow up with. Unnepo is a free Chrome extension for students.",
  robots: AD_ROBOTS,
};

export default async function FeaturesPage({ searchParams }: { searchParams: AdParams }) {
  const { view, source, unsubscribed } = await adContext(searchParams, "get-features");

  return (
    <AdShell unsubscribed={unsubscribed}>
      <main className="flex flex-col gap-14 pb-16 pt-2 sm:gap-20 sm:pt-8">
        <section className="flex flex-wrap items-center gap-x-12 gap-y-8">
          <div className="flex min-w-0 flex-[1_1_420px] flex-col items-start gap-5">
            <AdHeadline>Your whole job search, in one extension.</AdHeadline>
            <p className="m-0 max-w-[520px] text-[clamp(16px,2vw,19px)] leading-normal text-[#B4B4BC]">
              Fill the form, write the letter, track the job, email the right person. Unnepo does all four from your resume.
            </p>
            <InstallCta view={view} source={source} />
          </div>
          <div className="min-w-0 flex-[1_1_420px]">
            <DemoAnimation />
          </div>
        </section>

        <section aria-labelledby="features-title" className="flex flex-col gap-6">
          <AdSectionTitle><span id="features-title">What it does</span></AdSectionTitle>
          <FeatureGrid />
        </section>

        <section className="flex flex-col items-center gap-5 rounded-2xl border border-[#26262C] bg-[#111114] px-5 py-10 text-center sm:py-14">
          <AdSectionTitle>Free to start. No card.</AdSectionTitle>
          <p className="m-0 max-w-[480px] text-[15px] leading-relaxed text-[#B4B4BC]">Autofill and tracking are free, for good. Free also writes three cover letters, three answers and three emails a day.</p>
          <InstallCta view={view} source={source} center />
        </section>
      </main>
    </AdShell>
  );
}
