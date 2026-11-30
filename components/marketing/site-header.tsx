import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { FounderLink } from "@/components/marketing/founder-note";

const NAV_LINK = "py-3 text-[#9A9AA3] hover:text-white";

/** The marketing header: the home page's sections, the Plans page, the founder's note and Log in. A phone keeps Log in in view and folds the rest into a menu. */
export function SiteHeader() {
  return (
    <header className="flex items-center justify-between gap-x-6 max-sm:border-b max-sm:border-[#1F1F24] max-sm:py-3 sm:flex-wrap sm:gap-y-3 sm:py-6">
      <Logo href="/" className="text-xl font-bold tracking-[-0.6px]" />
      <nav aria-label="Main" className="flex flex-wrap gap-x-6 gap-y-1 text-sm max-sm:hidden">
        <Link href="/#demo" className={NAV_LINK}>How it works</Link>
        <Link href="/plans" className={NAV_LINK}>Plans</Link>
        <FounderLink />
        <Link href="/login" className={NAV_LINK}>Log in</Link>
      </nav>
      <div className="flex items-center gap-2 text-sm sm:hidden">
        <Link href="/login" className={`${NAV_LINK} px-2`}>Log in</Link>
        <details className="group relative">
          <summary aria-label="Menu" className="flex h-11 w-11 cursor-pointer list-none items-center justify-center text-[#F7F7F8] [&::-webkit-details-marker]:hidden">
            <svg aria-hidden viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 6h14M3 10h14M3 14h14" className="group-open:hidden" /><path d="M5 5l10 10M15 5L5 15" className="hidden group-open:inline" /></svg>
          </summary>
          <nav aria-label="Main" className="absolute right-0 top-full z-20 flex w-52 flex-col border-2 border-[#26262C] bg-[#0C0C0E] px-4 py-1">
                <Link href="/#demo" className={NAV_LINK}>How it works</Link>
            <Link href="/plans" className={NAV_LINK}>Plans</Link>
            <div className="flex [&>button]:text-left"><FounderLink /></div>
          </nav>
        </details>
      </div>
    </header>
  );
}

/** The marketing footer. */
export function SiteFooter({ contactEmail }: { contactEmail: string }) {
  const link = "underline-offset-4 hover:text-white hover:underline";
  return (
    <footer className="border-t border-[#17171B] py-7 text-[13px] text-[#9A9AA3]">
      Unnepo · Built for students · <Link href="/plans" className={link}>Plans</Link> · <Link href="/story" className={link}>Our story</Link> · <Link href="/guides" className={link}>Guides</Link> · <Link href="/privacy" className={link}>Privacy Policy</Link> · <Link href="/terms" className={link}>Terms of Service</Link> · Contact <a href={`mailto:${contactEmail}`} className={link}>{contactEmail}</a>
    </footer>
  );
}
