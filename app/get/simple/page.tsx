import type { Metadata } from "next";
import { AD_ROBOTS, AdHeadline, AdShell, InstallCta, adContext, type AdParams } from "@/components/marketing/ad-page";

/** The barest ad landing page: one line, one sentence, one button. For ads that already did the explaining. */
export const metadata: Metadata = {
  title: "Job applications, filled in one click · Unnepo",
  description: "Unnepo is a free Chrome extension that fills job applications from your resume.",
  robots: AD_ROBOTS,
};

export default async function SimplePage({ searchParams }: { searchParams: AdParams }) {
  const { view, source, unsubscribed } = await adContext(searchParams, "get-simple");

  return (
    <AdShell unsubscribed={unsubscribed}>
      <main className="flex min-h-[70vh] flex-col items-center justify-center gap-6 pb-16 pt-6 text-center">
        <AdHeadline className="max-w-[860px]">Job applications, filled in one&nbsp;click.</AdHeadline>
        <p className="m-0 max-w-[520px] text-[clamp(16px,2vw,19px)] leading-normal text-[#B4B4BC]">
          Open the application. Press Fill. Unnepo types it all in from your resume, and you press Submit.
        </p>
        <InstallCta view={view} source={source} center />
      </main>
    </AdShell>
  );
}
