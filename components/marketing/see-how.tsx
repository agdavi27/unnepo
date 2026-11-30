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
      className="relative inline-flex min-h-[56px] w-full items-center justify-center gap-2.5 overflow-hidden rounded-[10px] border border-[#F7F7F8] bg-[#F7F7F8] px-6 text-base font-semibold text-[#070708] transition-transform active:scale-[0.97]"
    >
      <span aria-hidden className="see-how-shine pointer-events-none absolute inset-y-0 left-0 w-2/5 bg-[linear-gradient(100deg,transparent,rgba(61,139,255,0.35),transparent)]" />
      <span className="relative">See how it works</span>
      <span aria-hidden className="relative -mt-[8px] flex flex-col leading-none">
        {[0, 0.2, 0.4].map((delay, i) => (
          <svg key={delay} viewBox="0 0 16 10" className={`see-how-chevron h-2.5 w-4 ${i ? "-mt-1" : ""}`} style={{ animationDelay: `${delay}s` }} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 2.5l5 5 5-5" /></svg>
        ))}
      </span>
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
