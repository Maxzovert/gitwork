import Link from "next/link";
import { redirect } from "next/navigation";

import { MfaChallengeForm } from "@/components/mfa-challenge-form";
import { AuthShell } from "@/components/auth-shell";
import { getSessionUser } from "@/lib/auth0";
import { readMfaPendingUserId } from "@/lib/security-session";
import { safeReturnTo } from "@/lib/safe-return-to";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function TwoFactorPage({ searchParams }: Props) {
  const params = await searchParams;
  const returnTo = safeReturnTo(
    typeof params.returnTo === "string" ? params.returnTo : undefined,
  );
  const pendingUserId = await readMfaPendingUserId();
  if (!pendingUserId) {
    const sessionUser = await getSessionUser();
    if (sessionUser?.userId) {
      redirect(
        `/api/auth/mfa-challenge?returnTo=${encodeURIComponent(returnTo || "/dashboard")}`,
      );
    }
    redirect("/sign-in");
  }

  const user = await db.user.findUnique({
    where: { id: pendingUserId },
    select: { emailAdress: true, totpEnabled: true },
  });
  if (!user?.totpEnabled) {
    redirect("/sign-in");
  }

  return (
    <AuthShell>
      <div className="mx-auto w-full max-w-md">
        <div className="mb-6 text-center">
          <h1 className="font-display text-2xl tracking-[-0.02em] text-[#141413]">
            Two-factor authentication
          </h1>
          <p className="mt-2 text-sm text-[#696969]">
            Enter the 6-digit code from your authenticator app for{" "}
            <span className="font-medium text-[#141413]">{user.emailAdress}</span>
            . You can also use a backup code.
          </p>
        </div>
        <MfaChallengeForm returnTo={returnTo || "/projects"} />
        <p className="mt-6 text-center text-sm text-[#696969]">
          Wrong account?{" "}
          <Link href="/sign-in" className="font-medium text-[#141413] underline">
            Sign in again
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
