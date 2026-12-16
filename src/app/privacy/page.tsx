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
  title: "Privacy Policy — Gitwork",
  description:
    "What Gitwork collects, how repository and meeting data is used, and how to ask for a copy or deletion.",
};

export default function PrivacyPage() {
  return (
    <PublicPage>
      <PageIntro eyebrow="Privacy" title="Privacy Policy">
        <p>
          Gitwork is operated by Verience Studio. This policy explains what we
          collect when you use the product and the providers who process it
          with us.
        </p>
        <p>Last updated December 11, 2026.</p>
      </PageIntro>

      <div className="mt-12 max-w-3xl space-y-10">
        <LegalSection title="Who this covers">
          <p>
            This policy applies to the Gitwork website, accounts, and workspace
            at the domain where you signed up. It covers account holders and
            people invited into a project.
          </p>
        </LegalSection>

        <LegalSection title="Account information">
          <p>When you create an account we store:</p>
          <ul>
            <li>Name, email address, and profile image when your sign-in provider supplies them</li>
            <li>A sign-in identifier from Auth0, Google, or GitHub, or a password hash for password accounts</li>
            <li>Your GitHub user id after you connect GitHub</li>
            <li>The country you choose for billing, which sets checkout currency</li>
            <li>Plan, AI credit balance, and payment records</li>
            <li>Notification preferences</li>
          </ul>
          <p>
            API tokens you save in Settings, including an optional GitHub
            personal access token, are stored as AES-256-GCM ciphertext. We
            keep only the last four characters for display.
          </p>
        </LegalSection>

        <LegalSection title="Repository and workspace data">
          <p>
            After you connect a GitHub repository, Gitwork reads the repository,
            branch, and commits you select so it can index the project. We
            store file contents needed for search, vector embeddings, commit
            summaries, overviews, architecture notes, pull request digests,
            release drafts, and the questions you ask. Connect only repositories
            you are allowed to share with us.
          </p>
          <p>
            Teammates you invite can see the shared project, including saved
            answers and meeting issues, according to their role.
          </p>
        </LegalSection>

        <LegalSection title="Meetings">
          <p>
            If you upload meeting audio, the file is stored with Cloudinary and
            transcribed with AssemblyAI. We keep the transcript, chapters, and
            issue drafts next to the project. Upload recordings only when you
            have the right to do so, including consent from people on the call
            where your local law requires it.
          </p>
        </LegalSection>

        <LegalSection title="How we use it">
          <ul>
            <li>Run the workspace: indexing, Q&amp;A, summaries, digests, and release drafts</li>
            <li>Meter AI credits and apply the plan you purchased</li>
            <li>Send account, indexing, meeting, and product emails you have turned on</li>
            <li>Detect abuse, secure sign-in, and fix errors</li>
            <li>Respond when you write to us</li>
          </ul>
          <p>
            We do not sell personal information. We do not use your private
            repositories to train a public model.
          </p>
        </LegalSection>

        <LegalSection title="AI processing">
          <p>
            Questions, indexed code, commit diffs, meeting transcripts, and
            related prompts are sent to Google Gemini to generate answers and
            summaries. Those providers process the content to return a result
            for your workspace. AI output can be wrong. Review it before you
            rely on it or publish it.
          </p>
        </LegalSection>

        <LegalSection title="Payments">
          <p>
            Paid plans and credit packs are charged through Stripe as one-time
            payments. Stripe receives your email, the amount, currency, and
            payment method. We store the order, amount, currency, and whether
            it was paid. We do not store full card numbers.
          </p>
        </LegalSection>

        <LegalSection title="Service providers">
          <p>We share data with processors that run the product:</p>
          <ul>
            <li>Auth0 and Google, for sign-in</li>
            <li>GitHub, for repository access you authorize</li>
            <li>Google Gemini, for AI answers and summaries</li>
            <li>AssemblyAI and Cloudinary, for meeting audio</li>
            <li>Stripe, for checkout</li>
            <li>Resend, for email</li>
            <li>Sentry, for error reports with secrets redacted</li>
            <li>Our database, hosting, and rate-limiting infrastructure</li>
          </ul>
          <p>
            We also disclose information if the law requires it, or to protect
            Gitwork, our users, or someone else from harm.
          </p>
        </LegalSection>

        <LegalSection title="Retention">
          <p>
            We keep account and project data while your account is open and the
            project has not been deleted. Deleting a project removes it from
            the workspace. Payment records are kept for accounting. Error logs
            are kept for a shorter operational window.
          </p>
        </LegalSection>

        <LegalSection title="Your requests">
          <p>
            Email{" "}
            <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> to ask for
            a copy of your account data, a correction, or deletion of your
            account. We may need to confirm you control the email on the
            account. Some records, such as completed payments, may be kept
            where the law requires it.
          </p>
          <p>
            You can disconnect GitHub, delete projects, and turn notification
            emails off in the product.
          </p>
        </LegalSection>

        <LegalSection title="Security and children">
          <p>
            We use encryption in transit, encrypted token storage, and access
            controls on project data. No method of storage is perfect. Use a
            unique password and only connect repositories you trust this
            workspace with.
          </p>
          <p>
            Gitwork is not directed at children under 16, and we do not
            knowingly collect their information.
          </p>
        </LegalSection>

        <LegalSection title="Changes">
          <p>
            If we change this policy, we will update the date on this page. If
            a change materially affects how we use repository or meeting
            content, we will also send a notice to the email on your account
            when we have one.
          </p>
          <p>
            Questions go to{" "}
            <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> or the{" "}
            <Link href="/contact">contact page</Link>.
          </p>
        </LegalSection>

        <LegalLinks />
      </div>
    </PublicPage>
  );
}
