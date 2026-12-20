import { redirect } from "next/navigation";

import { getSessionUser } from "@/lib/auth0";
import { ensureDbUser } from "@/lib/ensure-user";
import { safeReturnTo } from "@/lib/safe-return-to";
import { hasValidMfaOk } from "@/lib/security-session";
import { db } from "@/server/db";

/**
 * Signed-in app shells must finish authenticator 2FA before loading
 * workspace data. Cookie writes happen in the MFA challenge route.
 */
export async function requireSignedInMfa(returnTo: string) {
  const sessionUser = await getSessionUser();
  if (!sessionUser?.userId) {
    redirect("/sign-in");
  }

  const userId = await ensureDbUser();
  const security = await db.user.findUnique({
    where: { id: userId },
    select: { totpEnabled: true, sessionVersion: true },
  });
  if (!security) {
    redirect("/sign-in");
  }

  if (security.totpEnabled) {
    const mfaOk = await hasValidMfaOk(userId, security.sessionVersion);
    if (!mfaOk) {
      const next = safeReturnTo(returnTo, "/dashboard");
      redirect(
        `/api/auth/mfa-challenge?returnTo=${encodeURIComponent(next)}`,
      );
    }
  }

  return userId;
}
