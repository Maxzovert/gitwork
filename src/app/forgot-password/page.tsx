import Link from "next/link";

import { ForgotPasswordForm } from "@/components/forgot-password-form";
import { AuthShell } from "@/components/auth-shell";

export default function ForgotPasswordPage() {
  return (
    <AuthShell subtitle="Reset your password">
      <div className="flex flex-col gap-5 rounded-2xl border border-[#d1cdc7] bg-[#fcfbfa] p-6 shadow-[0_20px_50px_-28px_rgba(20,20,19,0.35)] sm:p-8">
        <p className="text-sm text-[#696969]">
          Enter the email on your password account. We will send a Gitwork link
          to choose a new password. Google and GitHub accounts stay on those
          buttons.
        </p>
        <ForgotPasswordForm />
        <p className="text-center text-sm text-[#696969]">
          <Link
            href="/sign-in"
            className="font-medium text-[#141413] underline-offset-2 hover:underline"
          >
            Back to sign in
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
