import { DemoAnimation } from "@/components/marketing/demo-animation";
import { FloatingProof } from "@/components/marketing/floating-proof";
import { InstallLinkForm } from "@/components/marketing/install-link-form";
import { BackToTop, SeeHowItWorks } from "@/components/marketing/see-how";
import { SiteFooter, SiteHeader } from "@/components/marketing/site-header";
import { CHROME_STORE_URL, CONTACT_EMAIL } from "@/lib/config";
import { DEMO_HOME_MEDIA } from "@/lib/install-link";
import type { InstallView } from "@/lib/install-view";

/** Add to Chrome on a computer that can add the extension; the email-me-the-link form everywhere else. Then See how it works. */
function InstallButtons({ view }: { view: InstallView }) {
  return (
    <div className="flex w-full max-w-[440px] flex-col gap-3">
      {view === "email" ? (
        <InstallLinkForm source="home" quiet />
      ) : (
        <a
          href={CHROME_STORE_URL}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-[54px] w-full items-center justify-center rounded-[10px] bg-[#3D8BFF] px-6 text-base font-semibold text-bg transition-colors hover:bg-[#5A9DFF]"
        >
          Add to Chrome, it&apos;s free
        </a>
      )}
      <SeeHowItWorks />
    </div>
  );
}

/**
 * The home page, kept minimal: the pitch with one way in (Add to Chrome, or on a phone the email-me-the-link form)
 * and See how it works, which glides down to the demo. The plans are on /plans.
 */
export function Landing({ view = "chrome" }: { view?: InstallView }) {
  return (
    <div className="bg-bg px-[clamp(16px,5vw,72px)] text-ink">
      <div className="mx-auto flex w-full max-w-[1192px] flex-col">
        <SiteHeader />

        <main className="contents">
          {/* The pitch, over faint drifting bits of the demo (out to the screen's edges on a phone). */}
          <section className="relative isolate flex min-h-[calc(100svh-72px)] flex-col items-center justify-center gap-6 py-14 text-center max-sm:-mx-[clamp(16px,5vw,72px)] max-sm:px-[clamp(16px,5vw,72px)]">
            <div aria-hidden className="hero-dots pointer-events-none absolute inset-0 -z-20" />
            <FloatingProof />
            <h1 className="m-0 max-w-[820px] text-balance text-[clamp(40px,6vw,80px)] font-bold leading-[1.02] tracking-[-0.045em]">
              Your whole job search, in{" "}
              <span className="relative whitespace-nowrap">
                <span aria-hidden className="hero-mark absolute inset-x-[-0.04em] bottom-[0.06em] -z-10 h-[0.3em] rounded-[0.06em] bg-[#3D8BFF]" />
                one extension.
              </span>
            </h1>
            <p className="m-0 max-w-[520px] text-pretty text-[clamp(17px,2vw,20px)] leading-normal text-[#B4B4BC]">Fill the form, write the letter, track the job, email the right person. Unnepo does all four from your resume.</p>
            <div className="mt-2 flex w-full justify-center"><InstallButtons view={view} /></div>
            <p className="m-0 text-[13px] text-[#9A9AA3]">Free plan available for students.</p>
          </section>

          {/* On a phone the demo runs edge to edge (out past the page's side padding); wider screens keep it framed. */}
          <section id="demo" aria-label="Demo" className="flex min-h-[100svh] scroll-mt-4 flex-col items-center justify-center gap-10 py-16 max-sm:-mx-[clamp(16px,5vw,72px)]">
            <DemoAnimation media={DEMO_HOME_MEDIA} className="w-full max-w-[960px]" imgClassName="sm:border-4 sm:border-[#F7F7F8] sm:shadow-[8px_8px_0_#3D8BFF]" />
            <BackToTop />
          </section>
        </main>

        <SiteFooter contactEmail={CONTACT_EMAIL} />
      </div>
    </div>
  );
}
