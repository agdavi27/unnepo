import { headers } from "next/headers";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { InstallLinkForm } from "@/components/marketing/install-link-form";
import { CHROME_STORE_URL, CONTACT_EMAIL } from "@/lib/config";
import { installView, type InstallView } from "@/lib/install-view";

/**
 * The frame and install button the ad landing pages share (/get and its variants under /get/*). Each variant only
 * writes its own pitch; the header, the unsubscribe notice, the footer and the Add to Chrome / email-me-the-link
 * choice live here so they stay the same everywhere.
 */

export type AdParams = Promise<Record<string, string | string[] | undefined>>;
export type AdContext = { view: InstallView; source: string; unsubscribed?: string };

/** Reads the view override, the campaign and the unsubscribe notice from the URL, and the User-Agent from the request. */
export async function adContext(searchParams: AdParams, fallbackSource: string): Promise<AdContext> {
  const params = await searchParams;
  const one = (key: string) => (typeof params[key] === "string" ? (params[key] as string) : undefined);
  return {
    view: installView((await headers()).get("user-agent"), one("view")),
    source: one("utm_campaign") || one("utm_source") || fallbackSource,
    unsubscribed: one("unsubscribed"),
  };
}

export function AdShell({ unsubscribed, children }: { unsubscribed?: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-bg px-4 text-ink sm:px-[clamp(16px,5vw,72px)]">
      <div className="mx-auto flex w-full max-w-[1120px] flex-col">
        <header className="flex items-center justify-between py-5">
          <Logo href="/" className="text-xl font-bold tracking-[-0.6px]" />
          <Link href="/demo" className="py-3 text-sm text-[#9A9AA3] hover:text-white">See how it works</Link>
        </header>

        {unsubscribed && (
          <p role="status" className="m-0 mb-4 rounded-xl border border-[#26262C] bg-[#111114] p-4 text-sm text-[#B4B4BC]">
            {unsubscribed === "1" ? "You're unsubscribed. We won't email you about the install link again." : "That unsubscribe link didn't match anything, so there's nothing to stop."}
          </p>
        )}

        {children}

        <footer className="border-t border-[#17171B] py-6 text-[13px] text-[#9A9AA3]">
          Unnepo · Built for students · <Link href="/privacy" className="underline-offset-4 hover:text-white hover:underline">Privacy</Link> · <Link href="/terms" className="underline-offset-4 hover:text-white hover:underline">Terms</Link> · <a href={`mailto:${CONTACT_EMAIL}`} className="underline-offset-4 hover:text-white hover:underline">{CONTACT_EMAIL}</a>
        </footer>
      </div>
    </div>
  );
}

/** Chrome on a computer gets one Add to Chrome button; everything else gets the email-me-the-link form. */
export function InstallCta({ view, source, center = false }: { view: InstallView; source: string; center?: boolean }) {
  if (view === "chrome") {
    return (
      <div className={`flex w-full flex-col gap-3 ${center ? "items-center" : "items-start"}`}>
        <a
          href={CHROME_STORE_URL}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-[64px] w-full items-center justify-center rounded-[12px] bg-[#3D8BFF] px-8 text-lg font-semibold text-bg transition-colors hover:bg-[#5A9DFF] sm:w-auto"
        >
          Add to Chrome — it&apos;s free
        </a>
        <p className="m-0 text-[13px] text-[#9A9AA3]">Free for students, no card. Takes 10 seconds.</p>
      </div>
    );
  }
  return (
    <div className={`flex w-full max-w-[460px] flex-col gap-3 ${center ? "mx-auto text-left" : ""}`}>
      <p className="m-0 text-[15px] leading-relaxed text-[#F7F7F8]">
        <span className="font-semibold">It runs in Chrome on your laptop.</span> <span className="text-[#B4B4BC]">We&apos;ll email you the link so it&apos;s waiting there.</span>
      </p>
      <InstallLinkForm source={source} />
    </div>
  );
}

/** A big headline in the house style. */
export function AdHeadline({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <h1 className={`m-0 text-balance text-[clamp(36px,6vw,72px)] font-bold leading-[0.98] tracking-[-0.045em] ${className}`}>{children}</h1>;
}

/** A section heading below the fold. */
export function AdSectionTitle({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <h2 className={`m-0 text-balance text-[clamp(26px,3.6vw,40px)] font-bold leading-[1.05] tracking-[-0.035em] ${className}`}>{children}</h2>;
}

/** Shared metadata bits: the ad pages stay out of search. */
export const AD_ROBOTS = { index: false, follow: false } as const;
