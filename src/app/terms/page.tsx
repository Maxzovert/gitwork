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
  title: "Terms & Conditions — Gitwork",
  description:
    "The terms for using Gitwork, including accounts, GitHub access, plans, credits, and AI output.",
};

export default function TermsPage() {
  return (
    <PublicPage>
      <PageIntro eyebrow="Terms" title="Terms & Conditions">
        <p>
          These terms are the agreement between you and Verience Studio for
          Gitwork. Creating an account, or using a project someone invited you
          to, means you accept them.
        </p>
        <p>Last updated December 11, 2026.</p>
      </PageIntro>

      <div className="mt-12 max-w-3xl space-y-10">
        <LegalSection title="The service">
          <p>
            Gitwork is an AI workspace for GitHub repositories. It indexes a
            repo you connect, answers questions about that code, summarizes
            commits and pull requests, drafts release notes, and can turn
            meeting audio into issue drafts. Features depend on your plan and
            remaining AI credits. See the <Link href="/pricing">pricing page</Link>{" "}
            for current limits.
          </p>
        </LegalSection>

        <LegalSection title="Accounts">
          <p>
            You need an account to use the workspace. Keep your sign-in
            credentials to yourself and tell us if you think someone else is
            using your account. You are responsible for activity under your
            account, including invites you send.
          </p>
          <p>
            You must give accurate account information and be old enough to
            enter a contract where you live. Gitwork is not offered to children
            under 16.
          </p>
        </LegalSection>

        <LegalSection title="GitHub and your content">
          <p>
            Connecting GitHub authorizes Gitwork to read the repositories,
            branches, commits, and pull requests you select, and to create
            draft releases or issues when you ask it to. You confirm you have
            the rights to grant that access. We use that content to provide the
            workspace, as described in the <Link href="/privacy">Privacy Policy</Link>.
          </p>
          <p>
            You keep ownership of your code, questions, meeting recordings, and
            other content you submit. You give us a license to host, index,
            and process that content solely to operate Gitwork for you and the
            people you invite. That license ends when the content is deleted
            from the service, except for copies we must keep for security,
            backups, or legal records.
          </p>
        </LegalSection>

        <LegalSection title="Acceptable use">
          <p>You agree not to:</p>
          <ul>
            <li>Connect repositories or recordings you are not allowed to share</li>
            <li>Upload malware or content that is illegal to possess</li>
            <li>Probe, scrape, or overload the service except through the product itself</li>
            <li>Resell access, share a seat beyond your plan, or bypass credit or file limits</li>
            <li>Use output to violate someone else&apos;s rights or to mislead people that an AI draft is a human review</li>
          </ul>
          <p>
            We may suspend a project or account that breaks these rules, or
            that creates a security risk.
          </p>
        </LegalSection>

        <LegalSection title="Plans, credits, and payments">
          <p>
            Free includes a lifetime credit allotment and tighter feature
            limits. Pro and Plus are prepaid 30-day or 365-day purchases, not
            auto-renewing subscriptions. When the period ends, paid entitlements
            stop unless you buy another period. Credit packs add AI credits and
            do not change your plan.
          </p>
          <p>
            Credits are spent when Gitwork runs AI or indexing work. A failed
            job returns the credits it charged. Running out of credits stops
            new AI work. Projects and saved answers stay. Prices are shown
            before you pay and are charged by Stripe in the currency for your
            billing country. Refunds follow the <Link href="/refund">Refund Policy</Link>.
          </p>
        </LegalSection>

        <LegalSection title="AI output">
          <p>
            Answers, summaries, issue drafts, and release notes are generated
            by a model. They can be incomplete or wrong. You are responsible
            for reviewing anything you ship, file on GitHub, or send to a
            teammate. Gitwork does not provide legal, security, or professional
            advice.
          </p>
        </LegalSection>

        <LegalSection title="Our intellectual property">
          <p>
            Gitwork, its interface, and the Gitwork name and mark belong to
            Verience Studio. These terms do not give you ownership of the
            product. You may not copy the service or use the mark in a way that
            suggests we endorse you, except to link to Gitwork.
          </p>
        </LegalSection>

        <LegalSection title="Availability">
          <p>
            We aim to keep Gitwork available, and we will change, pause, or
            remove features as the product develops. Third parties we depend
            on, including GitHub and model providers, can fail or change their
            terms. We are not liable for outages caused by those providers.
          </p>
        </LegalSection>

        <LegalSection title="Ending use">
          <p>
            You can stop using Gitwork at any time and email{" "}
            <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> to ask us
            to delete your account. We can close an account that violates these
            terms, that we cannot bill, or that we must close to comply with
            law. Sections that should survive — including content license
            limits, disclaimers, and liability — still apply after the account
            closes.
          </p>
        </LegalSection>

        <LegalSection title="Disclaimers and liability">
          <p>
            Gitwork is provided as available. To the extent the law allows, we
            disclaim implied warranties of merchantability, fitness for a
            particular purpose, and non-infringement. We do not warrant that
            indexing is complete or that AI output is accurate.
          </p>
          <p>
            To the extent the law allows, Verience Studio is not liable for
            indirect, incidental, special, or consequential damages, or for
            lost profits, lost code, or lost data. Our total liability for a
            claim arising out of the service is limited to the amount you paid
            us for Gitwork in the three months before the claim. These limits
            do not apply where the law forbids them, including liability for
            fraud or for death or personal injury caused by negligence.
          </p>
        </LegalSection>

        <LegalSection title="Changes and contact">
          <p>
            We may update these terms. The date at the top of this page will
            change when we do. If you keep using Gitwork after the update, the
            new terms apply. Mandatory consumer rights in your country still
            apply.
          </p>
          <p>
            Write to <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> or
            use the <Link href="/contact">contact page</Link>.
          </p>
        </LegalSection>

        <LegalLinks />
      </div>
    </PublicPage>
  );
}
