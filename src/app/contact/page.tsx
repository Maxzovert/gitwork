import type { Metadata } from "next";
import Link from "next/link";

import { ContactForm } from "@/components/contact-form";
import { PageIntro, PublicPage, SUPPORT_EMAIL } from "@/components/public-site";

export const metadata: Metadata = {
  title: "Contact — Gitwork",
  description:
    "Write to Gitwork about the product, billing, refunds, or a privacy request.",
};

const topics = [
  {
    title: "Product",
    body: "Questions about Q&A, indexing, meetings, digests, or your workspace.",
  },
  {
    title: "Billing",
    body: "A charge, a missing plan, or a refund. Include the date of the payment.",
  },
  {
    title: "Privacy",
    body: "Ask for a copy of your account data, a correction, or account deletion.",
  },
];

export default function ContactPage() {
  return (
    <PublicPage>
      <div className="grid items-start gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]">
        <div>
          <PageIntro eyebrow="Contact" title="Write to us">
            <p>
              We read every note sent to{" "}
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="text-[#141413] underline"
              >
                {SUPPORT_EMAIL}
              </a>
              . Use the form and we will reply to the address you enter.
            </p>
          </PageIntro>
          <ul className="mt-10 space-y-6">
            {topics.map((item) => (
              <li key={item.title}>
                <h2 className="font-display text-xl tracking-[-0.02em]">
                  {item.title}
                </h2>
                <p className="mt-1 max-w-md text-sm leading-[1.5] font-[450] text-[#696969]">
                  {item.body}
                </p>
              </li>
            ))}
          </ul>
          <p className="mt-10 text-sm font-[450] text-[#696969]">
            Refund rules are on the{" "}
            <Link href="/refund" className="text-[#141413] underline">
              refund policy
            </Link>
            . Account and repository data are covered in the{" "}
            <Link href="/privacy" className="text-[#141413] underline">
              privacy policy
            </Link>
            .
          </p>
        </div>
        <div className="rounded-[28px] border border-[#d1cdc7] bg-white p-6 sm:p-8">
          <ContactForm />
        </div>
      </div>
    </PublicPage>
  );
}
