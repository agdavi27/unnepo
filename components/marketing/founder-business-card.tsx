"use client";

import Image from "next/image";
import { useCallback, useState } from "react";

const SERIF = "font-[family-name:Georgia,'Times_New_Roman',serif]";
const HELVETICA = "font-[family-name:'Helvetica_Neue',Helvetica,Arial,sans-serif]";
const DREW_EMAIL = "agdavi27@colby.edu";
const FACE = "rounded-[8px] bg-white text-[#111] shadow-[0_30px_60px_-20px_rgba(0,0,0,0.85),0_0_0_1px_rgba(0,0,0,0.06)] [backface-visibility:hidden]";

/**
 * The founder page: a white business card with Drew's photo that reads "I'm CEO, Bitch." Tap it and it turns over
 * to the founder's note (the same words as FounderCard). The front sits in the page flow; the back is laid over it,
 * and the card grows to the back's height while it's turned, so the note never gets cut off.
 */
export function FounderBusinessCard() {
  const [flipped, setFlipped] = useState(false);
  const [backHeight, setBackHeight] = useState(0);
  const flip = () => setFlipped((value) => !value);
  const measureBack = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const observer = new ResizeObserver(() => setBackHeight(node.offsetHeight));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="flex w-full flex-col items-center gap-4">
      <div
        role="button"
        tabIndex={0}
        aria-pressed={flipped}
        aria-label={flipped ? "The founder's note. Tap to turn the card back over." : "Drew Davis's business card. Tap to read his note."}
        onClick={flip}
        onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); flip(); } }}
        className="group w-full max-w-[620px] cursor-pointer outline-none [perspective:1800px] focus-visible:[&>div]:ring-2 focus-visible:[&>div]:ring-[#3D8BFF]"
      >
        <div
          style={{ minHeight: flipped ? backHeight : undefined, transform: flipped ? "rotateY(180deg)" : undefined }}
          className={`relative rounded-[8px] transition-[transform,min-height,rotate] duration-700 [transform-style:preserve-3d] motion-reduce:transition-none ${flipped ? "" : "-rotate-2 group-hover:rotate-0"}`}
        >
          {/* Front: the card. */}
          <div aria-hidden={flipped} className={`${FACE} relative flex aspect-[3.5/2] w-full overflow-hidden`}>
            <div className="relative w-[38%] flex-none">
              <Image src="/founders/drew.jpg" alt="Drew Davis in a suit in front of the White House, shrugging" fill sizes="(min-width: 640px) 240px, 38vw" className="object-cover object-[50%_45%]" priority />
            </div>
            <div className="flex min-w-0 flex-1 flex-col px-[5%] py-[5%]">
              <span className={`${HELVETICA} text-[clamp(12px,2.4vw,19px)] font-bold tracking-[-0.5px]`}>unnepo<span className="text-[#3D8BFF]">.</span></span>
              <div className="flex flex-1 flex-col items-center justify-center">
                <p className={`m-0 ${HELVETICA} text-[clamp(19px,4.8vw,38px)] leading-[1.15] tracking-[-0.5px]`}>I&apos;m CEO,</p>
                <p className={`m-0 ${HELVETICA} text-[clamp(19px,4.8vw,38px)] font-bold leading-[1.15] tracking-[-0.5px]`}>Bitch.</p>
              </div>
              <div className={`flex flex-col ${HELVETICA} text-[clamp(8px,1.7vw,12px)] leading-snug text-[#555]`}>
                <span className="font-semibold text-[#111]">Drew Davis</span>
                <span>Founder &amp; CEO</span>
                <span>{DREW_EMAIL}</span>
              </div>
            </div>
          </div>

          {/* Back: the founder's note, laid over the front and turned around. */}
          <div
            aria-hidden={!flipped}
            ref={measureBack}
            className={`${FACE} absolute inset-x-0 top-0 flex flex-col gap-4 px-6 py-7 [transform:rotateY(180deg)] sm:gap-5 sm:px-10 sm:py-9`}
          >
            <h2 className={`m-0 ${SERIF} text-[clamp(24px,3.6vw,34px)] font-normal leading-[1.12] tracking-[-0.6px]`}>Nobody should have to apply to 200 jobs and pray.</h2>
            <div className={`flex flex-col gap-3 ${SERIF} text-[16px] leading-[1.6] text-[#333] sm:text-[17px]`}>
              <p className="m-0">The job market is broken. Networking is awkward. And the plan everyone hands you is the same resume, retyped into 200 forms.</p>
              <p className="m-0">So I built Unnepo. It fills out the forms, keeps every application in one place, and finds the people to follow up with.</p>
              <p className="m-0">It&apos;s free to start. If it helps, or if it breaks, tell me.</p>
            </div>
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
              <div>
                <p className="hand m-0 text-[40px] font-semibold leading-none">Drew</p>
                <p className="m-0 mt-1 text-sm text-[#666]">Founder &amp; CEO</p>
              </div>
              <a href={`mailto:${DREW_EMAIL}`} tabIndex={flipped ? 0 : -1} onClick={(event) => event.stopPropagation()} className="text-[15px] font-semibold text-[#111] underline-offset-4 hover:underline">{DREW_EMAIL}</a>
            </div>
          </div>
        </div>
      </div>
      <p className="m-0 text-[13px] text-[#9A9AA3]">{flipped ? "Tap the card to turn it back over." : "Tap the card to read my story."}</p>
    </div>
  );
}
