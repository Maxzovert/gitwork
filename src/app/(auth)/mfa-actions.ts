"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { safeReturnTo } from "@/lib/safe-return-to";

export type MfaActionState = {
  error?: string;
  ok?: boolean;
};

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

export async function verifyMfaChallenge(
  _prev: MfaActionState,
  formData: FormData,
): Promise<MfaActionState> {
  const code = String(formData.get("code") ?? "").trim();
  const returnTo = safeReturnTo(
    typeof formData.get("returnTo") === "string"
      ? String(formData.get("returnTo"))
      : undefined,
  );

  if (!code) {
    return { error: "Enter the 6-digit code from your authenticator app." };
  }

  const [
    { rateLimit },
    { db },
    securitySession,
    { decryptTotpSecret, verifyTotpCode, consumeBackupCode },
    appSession,
  ] = await Promise.all([
    import("@/lib/rate-limit"),
    import("@/server/db"),
    import("@/lib/security-session"),
    import("@/lib/totp"),
    import("@/lib/app-session"),
  ]);

  const pendingUserId = await securitySession.readMfaPendingUserId();
  if (!pendingUserId) {
    return {
      error: "This sign-in challenge expired. Sign in again.",
    };
  }

  const limited = await rateLimit({
    key: `mfa:${pendingUserId}`,
    limit: 12,
    windowMs: 15 * 60_000,
  });
  if (!limited.ok) {
    return { error: "Too many attempts. Try again later." };
  }

  const user = await db.user.findUnique({
    where: { id: pendingUserId },
    select: {
      id: true,
      emailAdress: true,
      firstName: true,
      lastName: true,
      imageUrl: true,
      passwordHash: true,
      totpEnabled: true,
      totpSecretEnc: true,
      totpBackupCodes: true,
      sessionVersion: true,
      githubUserId: true,
    },
  });

  if (!user?.totpEnabled || !user.totpSecretEnc) {
    await securitySession.clearMfaPendingCookie();
    return { error: "Two-factor authentication is not active on this account." };
  }

  let secret: string;
  try {
    secret = decryptTotpSecret(user.totpSecretEnc, user.id);
  } catch {
    return { error: "Could not verify this account. Contact support." };
  }

  const totpOk = await verifyTotpCode(secret, code);
  let usedBackup = false;
  let remainingHashes = asStringArray(user.totpBackupCodes);

  if (!totpOk) {
    const backup = await consumeBackupCode(code, remainingHashes);
    if (!backup.ok) {
      return { error: "Invalid authenticator or backup code." };
    }
    usedBackup = true;
    remainingHashes = backup.remaining;
  }

  if (usedBackup) {
    await db.user.update({
      where: { id: user.id },
      data: { totpBackupCodes: remainingHashes },
    });
  }

  await securitySession.clearMfaPendingCookie();
  await securitySession.setMfaOkCookie(user.id, user.sessionVersion);

  // Password users get a fresh app session after MFA.
  if (user.passwordHash) {
    const name =
      [user.firstName, user.lastName].filter(Boolean).join(" ") ||
      user.emailAdress;
    const token = await appSession.createAppSessionToken({
      userId: user.id,
      email: user.emailAdress,
      name,
      picture: user.imageUrl,
      signedInWithGithub: Boolean(user.githubUserId),
      authMethod: "password",
      sessionVersion: user.sessionVersion,
    });
    const jar = await cookies();
    jar.set(
      appSession.APP_SESSION_COOKIE,
      token,
      appSession.appSessionCookieOptions(),
    );
  }

  redirect(returnTo || "/projects");
}
