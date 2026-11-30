/**
 * Bits of the demo drifting faintly behind the home page's pitch: a filled field, a written letter, XP, an applied job.
 * Decoration only (hidden from screen readers, no taps); people who turn off motion see them hold still.
 */
const CHIP = "absolute whitespace-nowrap rounded-lg border border-[#26262C] bg-[#0C0C0E] px-2.5 py-2 text-[12px] text-[#F7F7F8] sm:px-3.5 sm:py-2.5 sm:text-[14px] hero-drift";

export function FloatingProof() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 select-none overflow-hidden opacity-50">
      <span className={`${CHIP} left-[-14px] top-[9%] sm:left-[3%] sm:top-[14%]`} style={{ animationDuration: "5s" }}>
        <span className="text-[#9A9AA3]">First name</span> John <span className="text-[#4ADE80]">✓</span>
      </span>
      <span className={`${CHIP} right-[-16px] top-[3%] sm:right-[4%] sm:top-[10%]`} style={{ animationDuration: "6.5s", animationDelay: "2s" }}>
        Stripe · <span className="text-[#3D8BFF]">Applied</span>
      </span>
      <span className={`${CHIP} right-[-10px] top-[88%] sm:right-[2%] sm:top-[46%]`} style={{ animationDuration: "6s", animationDelay: "1s" }}>
        Cover letter <span className="text-[#4ADE80]">written</span>
      </span>
      <span className={`${CHIP} left-[-8px] top-[56%] text-[#A57BFF] sm:left-[5%] sm:top-[62%]`} style={{ animationDuration: "5.5s", animationDelay: "0.5s" }}>
        +30 XP
      </span>
    </div>
  );
}
