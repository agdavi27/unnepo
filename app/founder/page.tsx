import type { Metadata } from "next";
import { Logo } from "@/components/brand/logo";
import { FounderBusinessCard } from "@/components/marketing/founder-business-card";

export const metadata: Metadata = {
  title: "A note from the founder · Unnepo",
  description: "Drew Davis on why he built Unnepo.",
};

export default function FounderPage() {
  return (
    <div className="min-h-screen bg-bg text-ink">
      <header className="flex items-center justify-between px-6 py-6 sm:px-10">
        <Logo href="/" className="text-xl font-bold tracking-[-0.6px]" />
      </header>
      <main className="mx-auto flex w-full max-w-[672px] flex-col items-center px-4 pb-16 pt-6 sm:pt-12">
        <FounderBusinessCard />
      </main>
    </div>
  );
}
