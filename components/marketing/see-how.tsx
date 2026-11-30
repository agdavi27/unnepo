"use client";

/** "See how it works": glides down to the demo (a jump for people who turn off motion). */
export function SeeHowItWorks({ target = "demo" }: { target?: string }) {
  return (
    <a
      href={`#${target}`}
      onClick={(event) => {
        const el = document.getElementById(target);
        if (!el) return;
        event.preventDefault();
        const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
        el.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
      }}
      className="inline-flex min-h-[54px] w-full items-center justify-center gap-2 rounded-[10px] border border-[#3A3A42] px-6 text-base font-semibold text-[#F7F7F8] transition-colors hover:bg-white/5"
    >
      See how it works
      <svg aria-hidden viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M8 3v10M3.5 8.5L8 13l4.5-4.5" /></svg>
    </a>
  );
}

/** Back to the top of the page, gliding like See how it works. */
export function BackToTop() {
  return (
    <button
      type="button"
      onClick={() => {
        const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
        window.scrollTo({ top: 0, behavior: still ? "auto" : "smooth" });
      }}
      className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full border border-[#3A3A42] px-6 text-[15px] font-semibold text-[#F7F7F8] transition-colors hover:bg-white/5"
    >
      <svg aria-hidden viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M8 13V3M3.5 7.5L8 3l4.5 4.5" /></svg>
      Back to top
    </button>
  );
}
