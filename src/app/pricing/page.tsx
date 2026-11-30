import Link from "next/link";

import { PlanComparisonTable } from "@/components/plan-comparison-table";
import { GitworkLogo } from "@/components/gitwork-logo";

export const metadata = {
  title: "Pricing — Gitwork",
  description:
    "Free, Pro, and Plus plans. Feature limits and AI credits stay separate.",
};

export default function PricingPage() {
  return (
    <div className="min-h-screen bg-[#f3f0ee] text-[#141413]">
      <header className="mx-auto flex max-w-[1280px] items-center justify-between px-6 py-6 sm:px-10 lg:px-12">
        <Link href="/" className="flex items-center">
          <GitworkLogo size={28} withWordmark />
        </Link>
        <div className="flex items-center gap-3">
          <Link
            href="/sign-in"
            className="text-sm font-medium tracking-[-0.02em] text-[#141413]"
          >
            Sign in
          </Link>
          <Link
            href="/sign-up"
            className="inline-flex items-center justify-center rounded-[20px] border-[1.5px] border-[#141413] bg-[#141413] px-5 py-1.5 text-sm font-medium text-[#f3f0ee]"
          >
            Get started
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-[1280px] px-6 pb-20 sm:px-10 lg:px-12">
        <p className="eyebrow inline-flex items-center gap-2 text-[#141413]">
          <span
            className="size-1.5 shrink-0 rounded-full bg-[#cf4500]"
            aria-hidden
          />
          Pricing
        </p>
        <h1 className="font-display mt-4 max-w-2xl text-[40px] leading-[1.05] tracking-[-0.02em] sm:text-[52px]">
          Plans unlock depth. Credits meter AI.
        </h1>
        <p className="mt-4 max-w-xl text-base leading-[1.45] text-[#696969]">
          Compare Free, Pro, and Plus. Projects are unlimited on every plan —
          gates are files, features, seats, and AI capacity.
        </p>

        <div className="mt-12">
          <PlanComparisonTable variant="public" />
        </div>
      </main>
    </div>
  );
}
