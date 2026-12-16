import type { Metadata } from "next";
import Link from "next/link";

import { PlanComparisonTable } from "@/components/plan-comparison-table";
import { PageIntro, PublicPage } from "@/components/public-site";
import {
  creditPackAmountMinor,
  formatMoney,
} from "@/lib/billing-currency";
import { CREDIT_PACKS } from "@/lib/stripe";

export const metadata: Metadata = {
  title: "Pricing — Gitwork",
  description:
    "Free, Pro, and Plus. Plans are prepaid monthly or yearly purchases. Credit packs add AI credits without changing your plan.",
};

export default function PricingPage() {
  return (
    <PublicPage>
      <PageIntro eyebrow="Pricing" title="Plans unlock depth. Credits meter AI.">
        <p>
          Compare Free, Pro, and Plus. Projects are unlimited on every plan.
          Gates are files, features, seats, and AI capacity. Pro is $8 a month
          or $90 a year. Plus is $16 a month or $180 a year. A month lasts 30
          days and a year lasts 365 days. Neither renews automatically. Other
          countries are charged in their local currency.
        </p>
      </PageIntro>

      <div className="mt-12">
        <PlanComparisonTable variant="public" />
      </div>

      <section className="mt-16">
        <h2 className="font-display text-3xl tracking-[-0.02em]">
          Credit packs
        </h2>
        <p className="mt-3 max-w-xl text-base leading-[1.45] font-[450] text-[#696969]">
          Top-ups add AI credits and leave your plan as it is. Prices below are
          USD. Checkout uses the currency for the country on your account.
          Packs follow the{" "}
          <Link href="/refund" className="text-[#141413] underline">
            refund policy
          </Link>
          .
        </p>
        <div className="mt-8 grid gap-4 sm:grid-cols-3">
          {CREDIT_PACKS.map((pack) => (
            <article
              key={pack.id}
              className="rounded-[28px] border border-[#d1cdc7] bg-white p-6"
            >
              <p className="text-sm font-medium tracking-[-0.02em]">
                {pack.name}
              </p>
              <p className="font-display mt-2 text-3xl tracking-[-0.03em]">
                {formatMoney(creditPackAmountMinor(pack.id, "usd"), "usd")}
              </p>
              <p className="mt-2 text-sm leading-[1.45] font-[450] text-[#696969]">
                {pack.credits.toLocaleString("en-US")} AI credits, added to
                your balance.
              </p>
            </article>
          ))}
        </div>
      </section>
    </PublicPage>
  );
}
