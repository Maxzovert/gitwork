import Link from "next/link";

import { AuthShell } from "@/components/auth-shell";
import { ResetPasswordForm } from "@/components/reset-password-form";
import { peekDemoResetToken } from "@/lib/password-reset";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function firstParam(value: string | string[] | undefined) {
  if (Array.isArray(value)) return value[0];
  return value;
}

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const params = await searchParams;
  const token = firstParam(params.token)?.trim() ?? "";
  const payload = token ? await peekDemoResetToken(token) : null;

  return (
    <AuthShell subtitle="Choose a new password">
      <div className="flex flex-col gap-5 rounded-2xl border border-[#d1cdc7] bg-[#fcfbfa] p-6 shadow-[0_20px_50px_-28px_rgba(20,20,19,0.35)] sm:p-8">
        {!token || !payload ? (
          <>
            <p className="rounded-lg bg-[#fdecea] px-3 py-2 text-sm text-[#8a1f11]">
              This reset link is invalid or has expired. Request a new one.
            </p>
            <Link
              href="/forgot-password"
              className="flex h-11 items-center justify-center rounded-xl bg-[#141413] text-sm font-medium text-[#f3f0ee] transition hover:bg-[#2a2928]"
            >
              Request new link
            </Link>
          </>
        ) : (
          <>
            <p className="text-sm text-[#696969]">
              Resetting password for{" "}
              <span className="font-medium text-[#141413]">{payload.email}</span>
            </p>
            <ResetPasswordForm token={token} />
          </>
        )}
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
