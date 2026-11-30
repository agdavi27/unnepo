import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/marketing/site-header";
import { CONTACT_EMAIL, ENTERPRISE_PLAN, PUBLIC_PLANS, REFUND_DAYS } from "@/lib/config";

export const metadata: Metadata = {
  title: "Plans · Unnepo",
  description: "Free for students, no card: unlimited autofill and tracking. Pro is $29.99 a month, or $99 a semester.",
};

const PIXEL = "font-[family-name:var(--font-pixel)]";

/** The plans, on their own page (linked from the menu), so the home page stays on what Unnepo does. */
export default function PlansPage() {
  return (
    <div className="min-h-screen bg-bg px-[clamp(16px,5vw,72px)] text-ink">
      <div className="mx-auto flex w-full max-w-[1192px] flex-col">
        <SiteHeader />
        <main className="flex flex-col gap-7 pb-20 pt-6 sm:pt-4">
          <div className="flex flex-col gap-3">
            <h1 className="m-0 text-[clamp(32px,4.4vw,52px)] font-bold leading-[1.02] tracking-[-1.5px]">Plans</h1>
            <p className="m-0 max-w-[560px] text-base leading-relaxed text-[#B4B4BC]">Free for students, no card: unlimited autofill and tracking. Upgrade when you want the right people to email.</p>
          </div>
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
        </main>
        <SiteFooter contactEmail={CONTACT_EMAIL} />
      </div>
    </div>
  );
}
