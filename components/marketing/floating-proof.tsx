"use client";

import { useEffect, useState } from "react";

/**
 * Bits of the demo drifting faintly behind the home page's pitch. Every couple of seconds one fades out and comes back
 * as something else Unnepo did (a filled field, a letter, an applied job, XP). Decoration only: hidden from screen
 * readers, no taps; people who turn off motion get them still and unchanging.
 */
type Bit = { lead?: string; main: string; tail?: string; tone?: string };

const BITS: Bit[] = [
  { lead: "First name", main: "John", tail: "✓" },
  { main: "Stripe ·", tail: "Applied", tone: "text-[#3D8BFF]" },
  { main: "+30 XP", tone: "text-[#A57BFF]" },
  { main: "Cover letter", tail: "written" },
  { lead: "Resume", main: "attached", tail: "✓" },
  { main: "Why Stripe?", tail: "answered" },
  { lead: "Recruiter", main: "email found", tail: "✓" },
  { main: "Follow up in 5 days", tone: "text-[#F2B227]" },
  { main: "Workday ·", tail: "7 fields ✓" },
  { lead: "Ava Chen", main: "Hiring manager" },
  { main: "Resume tailored to", tail: "Stripe" },
  { main: "Lever ·", tail: "Applied", tone: "text-[#3D8BFF]" },
  { main: "+10 XP", tone: "text-[#A57BFF]" },
  { main: "Greenhouse ·", tail: "Filled ✓" },
  { main: "Doomscroller", tail: "beaten", tone: "text-[#F2B227]" },
  { lead: "Sponsorship?", main: "No", tail: "✓" },
];

/** Where each bit sits: phone spots hug the screen edges, wider screens spread out to the sides. */
const SLOTS = [
  "left-[-14px] top-[8%] sm:left-[3%] sm:top-[12%]",
  "right-[-16px] top-[3%] sm:right-[4%] sm:top-[8%]",
  "right-[-30px] top-[21%] sm:right-[9%] sm:top-[27%]",
  "left-[-34px] top-[31%] sm:left-[8%] sm:top-[33%]",
  "right-[-22px] top-[45%] sm:right-[2%] sm:top-[48%]",
  "left-[-8px] top-[56%] sm:left-[4%] sm:top-[60%]",
  "right-[-10px] top-[88%] sm:right-[6%] sm:top-[72%]",
  "left-[-20px] top-[94%] sm:left-[11%] sm:top-[84%]",
  "max-sm:hidden sm:right-[14%] sm:top-[90%]",
  "max-sm:hidden sm:left-[16%] sm:top-[4%]",
];

const DRIFT = ["5s", "6.5s", "6s", "5.5s", "7s", "6.2s", "5.8s", "6.8s", "5.2s", "7.4s"];

export function FloatingProof() {
  // Slot i starts on bit i, so the server and the first paint agree; then one slot at a time swaps.
  const [shown, setShown] = useState(() => SLOTS.map((_, i) => i));
  const [fading, setFading] = useState(-1);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let next = 0;
    let swap: ReturnType<typeof setTimeout> | undefined;
    const tick = setInterval(() => {
      const slot = next;
      next = (next + 3) % SLOTS.length;
      setFading(slot);
      swap = setTimeout(() => {
        setShown((now) => {
          const used = new Set(now);
          const free = BITS.map((_, i) => i).filter((i) => !used.has(i));
          const copy = [...now];
          copy[slot] = free[Math.floor(Math.random() * free.length)] ?? now[slot];
          return copy;
        });
        setFading(-1);
      }, 700);
    }, 1800);
    return () => { clearInterval(tick); clearTimeout(swap); };
  }, []);

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 select-none overflow-hidden opacity-30">
      {SLOTS.map((slot, i) => {
        const bit = BITS[shown[i]];
        return (
          <span key={slot} className={`absolute ${slot} hero-drift`} style={{ animationDuration: DRIFT[i], animationDelay: `${(i % 4) * 0.5}s` }}>
            <span className={`block whitespace-nowrap rounded-lg border border-[#26262C] bg-[#0C0C0E] px-2.5 py-2 text-[12px] text-[#F7F7F8] transition-opacity duration-700 sm:px-3.5 sm:py-2.5 sm:text-[14px] ${fading === i ? "opacity-0" : "opacity-100"}`}>
              {bit.lead && <span className="text-[#9A9AA3]">{bit.lead} </span>}
              <span className={bit.tail ? "" : bit.tone ?? ""}>{bit.main}</span>
              {bit.tail && <span className={bit.tone ?? "text-[#4ADE80]"}> {bit.tail}</span>}
            </span>
          </span>
        );
      })}
    </div>
  );
}
