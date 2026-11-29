import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { DemoAnimation } from "@/components/marketing/demo-animation";
import { FeatureGrid } from "@/components/marketing/feature-grid";
import { FounderLink } from "@/components/marketing/founder-note";
import { InstallLinkForm } from "@/components/marketing/install-link-form";
import { Schools } from "@/components/marketing/schools";
import { Versus } from "@/components/marketing/versus";
import { CHROME_STORE_URL, CONTACT_EMAIL, ENTERPRISE_PLAN, PUBLIC_PLANS, REFUND_DAYS } from "@/lib/config";
import type { InstallView } from "@/lib/install-view";

const NAV_LINK = "py-3 text-[#9A9AA3] hover:text-white";
const PIXEL = "font-[family-name:var(--font-pixel)]";
const H2 = "m-0 text-balance text-[clamp(28px,3.8vw,44px)] font-bold leading-[1.04] tracking-[-1.3px]";

/** Add to Chrome and Sign up on a computer that can add the extension; the email-me-the-link form everywhere else. */
function InstallButtons({ view, center = false }: { view: InstallView; center?: boolean }) {
  if (view === "email") {
    return (
      <div className={`flex w-full max-w-[460px] flex-col gap-3 text-left ${center ? "mx-auto" : ""}`}>
        <p className="m-0 text-[15px] leading-relaxed text-[#F7F7F8]">
          <span className="font-semibold">It runs in Chrome on your laptop.</span> <span className="text-[#B4B4BC]">We&apos;ll email you the link so it&apos;s waiting there.</span>
        </p>
        <InstallLinkForm source="home" />
      </div>
    );
  }
  return (
    <div className={`flex flex-wrap items-center gap-3 ${center ? "justify-center" : ""}`}>
      <a
        href={CHROME_STORE_URL}
        target="_blank"
        rel="noreferrer"
        className="inline-flex min-h-[54px] items-center justify-center rounded-[10px] bg-[#3D8BFF] px-[26px] py-3.5 text-base font-semibold text-bg transition-colors hover:bg-[#5A9DFF]"
      >
        Add to Chrome, it&apos;s free
      </a>
      <Link href="/signup" className="inline-flex min-h-[54px] items-center justify-center rounded-[10px] border border-[#3A3A42] px-[22px] text-base font-semibold text-[#F7F7F8] transition-colors hover:bg-white/5">
        Sign up free
      </Link>
    </div>
  );
}

/**
 * The home page, laid out feature by feature: the pitch and the demo, the schools strip, what it does, how it
 * compares, and the plans. `view` "email" (a phone, or a browser that can't add Chrome extensions) swaps the
 * buttons for the install-link email form.
 */
export function Landing({ view = "chrome" }: { view?: InstallView }) {
  return (
    <div className="bg-bg px-[clamp(16px,5vw,72px)] text-ink">
      <div className="mx-auto flex w-full max-w-[1192px] flex-col">
        <header className="flex items-center justify-between gap-x-6 max-sm:border-b max-sm:border-[#1F1F24] max-sm:py-3 sm:flex-wrap sm:gap-y-3 sm:py-6">
          <Logo href="/" className="text-xl font-bold tracking-[-0.6px]" />
          <nav aria-label="Main" className="flex flex-wrap gap-x-6 gap-y-1 text-sm max-sm:hidden">
            <a href="#compare" className={NAV_LINK}>Why Unnepo</a>
            <a href="#how" className={NAV_LINK}>How it works</a>
            <a href="#pricing" className={NAV_LINK}>Plans</a>
            <FounderLink />
            <Link href="/login" className={NAV_LINK}>Log in</Link>
          </nav>
          {/* A phone keeps Log in in view and folds the rest into a menu, so the header stays one line. */}
          <div className="flex items-center gap-2 text-sm sm:hidden">
            <Link href="/login" className={`${NAV_LINK} px-2`}>Log in</Link>
            <details className="group relative">
              <summary aria-label="Menu" className="flex h-11 w-11 cursor-pointer list-none items-center justify-center text-[#F7F7F8] [&::-webkit-details-marker]:hidden">
                <svg aria-hidden viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 6h14M3 10h14M3 14h14" className="group-open:hidden" /><path d="M5 5l10 10M15 5L5 15" className="hidden group-open:inline" /></svg>
              </summary>
              <nav aria-label="Main" className="absolute right-0 top-full z-20 flex w-52 flex-col border-2 border-[#26262C] bg-[#0C0C0E] px-4 py-1">
                <a href="#compare" className={NAV_LINK}>Why Unnepo</a>
                <a href="#how" className={NAV_LINK}>How it works</a>
                <a href="#pricing" className={NAV_LINK}>Plans</a>
                <div className="flex [&>button]:text-left"><FounderLink /></div>
              </nav>
            </details>
          </div>
        </header>

        <main className="contents">
          <section className="flex flex-wrap items-center gap-x-12 gap-y-8 pb-16 pt-6 sm:pb-24">
            <div className="flex min-w-0 flex-[1_1_440px] flex-col items-start gap-5">
              <h1 className="m-0 text-balance text-[clamp(40px,5.6vw,76px)] font-bold leading-[0.98] tracking-[-0.045em]">Your whole job search, in one extension.</h1>
              <p className="m-0 max-w-[520px] text-[clamp(16px,2vw,19px)] leading-normal text-[#B4B4BC]">Fill the form, write the letter, track the job, email the right person. Unnepo does all four from your resume.</p>
              <InstallButtons view={view} />
              <p className="m-0 text-[13px] text-[#9A9AA3]">Free for students, no card: unlimited autofill and tracking. Pro is $99 a semester, and some schools cover it.</p>
            </div>
            <div className="min-w-0 flex-[1_1_440px]">
              <DemoAnimation />
            </div>
          </section>

          <Schools />

          <section id="how" className="flex scroll-mt-8 flex-col gap-6 pb-20">
            <div className="flex flex-col gap-3">
              <h2 className={H2}>What it does</h2>
              <p className="m-0 max-w-[620px] text-base leading-relaxed text-[#B4B4BC]">On a job board or the company&apos;s own site, the extension comes with you. You press Submit on every one.</p>
            </div>
            <FeatureGrid />
          </section>

          <section id="compare" className="flex scroll-mt-8 flex-col gap-6 pb-20">
            <div className="flex flex-col gap-3">
              <h2 className={H2}>Other AI tools sell you volume.<br />Volume lands in the bin.</h2>
              <p className="m-0 max-w-[620px] text-base leading-relaxed text-[#B4B4BC]">Auto-apply bots, chatbots and resume builders all bet on more applications. Even the auto-apply tools promise about 1 or 2 interviews per 100 applications.</p>
            </div>
            <Versus />
          </section>

          <section id="pricing" className="relative flex scroll-mt-8 flex-col gap-7 pb-20 pt-4">
            <h2 className="m-0 text-[clamp(28px,3.8vw,44px)] font-bold leading-[1.04] tracking-[-1.3px]">Plans</h2>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(280px,100%),1fr))] gap-6">
              {PUBLIC_PLANS.map((plan) => {
                const free = plan.id === "free";
                return (
                  <div key={plan.id} className={`flex flex-col gap-3.5 border-4 bg-[#0C0C0E] p-6 ${plan.popular ? "border-[#F7F7F8] shadow-[8px_8px_0_#3D8BFF]" : "border-[#26262C]"}`}>
                    <div className="flex items-center justify-between gap-3">
                      <p className={`m-0 ${PIXEL} text-xs leading-relaxed`}>{free ? "Free for students" : plan.name}</p>
                      {plan.popular && <span className={`${PIXEL} bg-[#3D8BFF] px-2 py-1 text-[9px] leading-none text-bg`}>RECOMMENDED</span>}
                    </div>
                    <p className="m-0 text-[44px] font-bold leading-none tracking-[-1.5px]">
                      {plan.priceLabel}
                      {plan.per && <span className="text-sm font-normal tracking-normal text-[#9A9AA3]"> / {plan.per}</span>}
                    </p>
                    {plan.altLabel && <p className="-mt-1.5 m-0 text-[13px] text-[#9A9AA3]">{plan.altLabel}</p>}
                    <p className="m-0 text-sm text-[#F7F7F8]">{plan.blurb}</p>
                    <ul className="m-0 flex flex-1 list-disc flex-col gap-2 pl-[18px] text-sm leading-[1.4] text-[#B4B4BC]">
                      {plan.features.map((feature) => <li key={feature}>{feature}</li>)}
                    </ul>
                    <Link
                      href="/signup"
                      className={`flex min-h-[46px] items-center justify-center rounded-[10px] text-sm font-semibold transition-colors ${plan.popular ? "bg-[#3D8BFF] text-bg hover:bg-[#5A9DFF]" : "border border-[#3A3A42] text-[#F7F7F8] hover:bg-white/5"}`}
                    >
                      {plan.cta}
                    </Link>
                    {plan.giftable && <Link href="/gift" className="-mt-1 text-center text-[13px] text-[#9A9AA3] underline-offset-4 hover:text-white hover:underline">Parent? Give it as a gift</Link>}
                  </div>
                );
              })}
            </div>
            <p className="m-0 text-sm text-[#9A9AA3]">Every plan: cancel in two clicks from Settings, and a full refund within {REFUND_DAYS} days of any payment, no questions asked. Outreach Season costs about a tenth of a career coach.</p>
            <p className="m-0 text-sm text-[#9A9AA3]">
              Buying for your school?{" "}
              <a href={`mailto:${ENTERPRISE_PLAN.contactEmail}?subject=${encodeURIComponent("Unnepo for our school")}`} className="text-[#F7F7F8] underline-offset-4 hover:underline">Contact us</a>
            </p>
          </section>

          <section className="mb-16 flex flex-col items-center gap-5 rounded-2xl border border-[#26262C] bg-[#111114] px-5 py-10 text-center sm:py-14">
            <h2 className={H2}>Free to start. No card.</h2>
            <p className="m-0 max-w-[480px] text-[15px] leading-relaxed text-[#B4B4BC]">Autofill and tracking are free, for good. Free also writes three cover letters, three answers and three emails a day.</p>
            <InstallButtons view={view} center />
          </section>
        </main>

        <footer className="border-t border-[#17171B] py-7 text-[13px] text-[#9A9AA3]">
          Unnepo · Built for students · <Link href="/story" className="underline-offset-4 hover:text-white hover:underline">Our story</Link> · <Link href="/guides" className="underline-offset-4 hover:text-white hover:underline">Guides</Link> · <Link href="/privacy" className="underline-offset-4 hover:text-white hover:underline">Privacy Policy</Link> · <Link href="/terms" className="underline-offset-4 hover:text-white hover:underline">Terms of Service</Link> · Contact <a href={`mailto:${CONTACT_EMAIL}`} className="underline-offset-4 hover:text-white hover:underline">{CONTACT_EMAIL}</a>
        </footer>
      </div>
    </div>
  );
}
