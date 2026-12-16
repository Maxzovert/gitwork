import type { Metadata } from "next";
import Link from "next/link";

import {
  LegalLinks,
  LegalSection,
  PageIntro,
  PublicPage,
  SUPPORT_EMAIL,
} from "@/components/public-site";

export const metadata: Metadata = {
  title: "Refund Policy — Gitwork",
  description:
    "How refunds work for Gitwork Pro, Plus, and credit packs. Plans are prepaid monthly or yearly purchases, not subscriptions.",
};

export default function RefundPage() {
  return (
    <PublicPage>
      <PageIntro eyebrow="Refunds" title="Refund Policy">
        <p>
          Pro and Plus are prepaid monthly or yearly purchases. Credit packs are
          one-time top-ups. Stripe charges the card. This page is how money
          comes back.
        </p>
        <p>Last updated December 11, 2026.</p>
      </PageIntro>

      <div className="mt-12 max-w-3xl space-y-10">
        <LegalSection title="What you can buy">
          <ul>
            <li>
              <strong>Free</strong> has no charge and nothing to refund.
            </li>
            <li>
              <strong>Pro and Plus</strong> last 30 days when bought monthly, or
              365 days when bought yearly. They do not renew on their own.
              Buying again starts another period.
            </li>
            <li>
              <strong>Credit packs</strong> add AI credits to your balance.
              They do not change your plan or feature limits.
            </li>
          </ul>
          <p>
            Current prices are on the <Link href="/pricing">pricing page</Link>.
            Checkout shows the amount in your billing currency before you pay.
          </p>
        </LegalSection>

        <LegalSection title="Plans">
          <p>
            Email us within 7 days of a Pro or Plus purchase and we will refund
            that payment if you have not used the paid plan&apos;s AI features
            in a material way. Indexing or questions that spent the period&apos;s
            credits count as use, because that work already called paid model
            providers.
          </p>
          <p>
            After 7 days, or after those credits have been used, the period is
            not refundable. You keep access until the period ends.
          </p>
        </LegalSection>

        <LegalSection title="Credit packs">
          <p>
            A credit pack is refundable within 7 days when none of the credits
            from that pack have been spent. Once any of those credits are used,
            the pack is not refundable. Credits are consumed as answers,
            indexing, digests, meetings, and other AI jobs run.
          </p>
        </LegalSection>

        <LegalSection title="Billing mistakes">
          <p>
            Duplicate charges and payments we cannot match to a plan or pack
            are refunded. Tell us the email on the account and the approximate
            time of the charge. If a checkout succeeds and the plan or credits
            never appear, we will apply them or refund the payment.
          </p>
        </LegalSection>

        <LegalSection title="Credits inside the product">
          <p>
            If an AI job fails after Gitwork has charged credits, those credits
            are returned to your balance. That is a product credit, not a
            payment refund. It does not send money back to your card.
          </p>
        </LegalSection>

        <LegalSection title="How to ask">
          <p>
            Write to{" "}
            <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> from the
            email on your account, or use the{" "}
            <Link href="/contact">contact page</Link> and choose Billing or
            refund. Include the date of the charge and whether it was a plan or
            a credit pack.
          </p>
          <p>
            Approved refunds go back to the original payment method through
            Stripe. Banks often take several business days to show the credit
            after Stripe accepts it.
          </p>
          <p>
            This policy does not limit rights you have under consumer law in
            your country.
          </p>
        </LegalSection>

        <LegalLinks />
      </div>
    </PublicPage>
  );
}
