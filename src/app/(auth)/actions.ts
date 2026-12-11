"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { safeReturnTo } from "@/lib/safe-return-to";

export type AuthActionState = {
  error?: string;
  ok?: boolean;
};

function splitName(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return {
    firstName: parts[0] ?? null,
    lastName: parts.length > 1 ? parts.slice(1).join(" ") : null,
  };
}

export async function signUpWithEmail(
  _prev: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  const password = String(formData.get("password") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const returnTo = safeReturnTo(
    typeof formData.get("returnTo") === "string"
      ? String(formData.get("returnTo"))
      : undefined,
  );

  if (!email || !password) {
    return { error: "Email and password are required." };
  }
  if (password.length < 8) {
    return { error: "Password must be at least 8 characters." };
  }

  const [{ rateLimit }, { db }, { hashPassword }, appSession] =
    await Promise.all([
      import("@/lib/rate-limit"),
      import("@/server/db"),
      import("@/lib/password"),
      import("@/lib/app-session"),
    ]);

  const limited = await rateLimit({
    key: `email-signup:${email}`,
    limit: 8,
    windowMs: 15 * 60_000,
  });
  if (!limited.ok) {
    return { error: "Too many attempts. Try again later." };
  }

  const existing = await db.user.findFirst({
    where: { emailAdress: { equals: email, mode: "insensitive" } },
    select: {
      passwordHash: true,
      auth0Sub: true,
      githubUserId: true,
    },
  });
  if (existing?.passwordHash) {
    return {
      error: "An account with this email already exists. Sign in instead.",
    };
  }
  if (existing?.auth0Sub || existing?.githubUserId) {
    return {
      error:
        "This email is already used with Google or GitHub. Continue with that instead.",
    };
  }

  let passwordHash: string;
  try {
    passwordHash = await hashPassword(password);
  } catch {
    return { error: "Password sign-up is not configured on this server." };
  }

  const { firstName, lastName } = splitName(name);
  let user: {
    id: string;
    emailAdress: string;
    firstName: string | null;
    lastName: string | null;
    sessionVersion: number;
  };
  try {
    user = await db.user.create({
      data: {
        emailAdress: email,
        passwordHash,
        firstName,
        lastName,
        accountType: "REAL",
      },
      select: {
        id: true,
        emailAdress: true,
        firstName: true,
        lastName: true,
        sessionVersion: true,
      },
    });
  } catch {
    return {
      error: "An account with this email already exists. Sign in instead.",
    };
  }

  const displayName =
    [user.firstName, user.lastName].filter(Boolean).join(" ") || email;
  const token = await appSession.createAppSessionToken({
    userId: user.id,
    email: user.emailAdress,
    name: displayName,
    signedInWithGithub: false,
    authMethod: "password",
    sessionVersion: user.sessionVersion,
  });
  const jar = await cookies();
  jar.set(
    appSession.APP_SESSION_COOKIE,
    token,
    appSession.appSessionCookieOptions(),
  );
  redirect(returnTo || "/projects");
}

export async function signInWithEmail(
  _prev: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  const password = String(formData.get("password") ?? "");
  const returnTo = safeReturnTo(
    typeof formData.get("returnTo") === "string"
      ? String(formData.get("returnTo"))
      : undefined,
  );

  if (!email || !password) {
    return { error: "Email and password are required." };
  }

  // Lazy-import server-only deps so the client action boundary stays thin for Turbopack.
  const [{ rateLimit }, { db }, { verifyPassword }, appSession, userAccess] =
    await Promise.all([
      import("@/lib/rate-limit"),
      import("@/server/db"),
      import("@/lib/password"),
      import("@/lib/app-session"),
      import("@/lib/user-access"),
    ]);

  const limited = await rateLimit({
    key: `email-login:${email}`,
    limit: 10,
    windowMs: 15 * 60_000,
  });
  if (!limited.ok) {
    return { error: "Too many sign-in attempts. Try again later." };
  }

  const account = await db.user.findFirst({
    where: { emailAdress: { equals: email, mode: "insensitive" } },
    select: {
      id: true,
      emailAdress: true,
      firstName: true,
      lastName: true,
      imageUrl: true,
      passwordHash: true,
      auth0Sub: true,
      githubUserId: true,
      sessionVersion: true,
      totpEnabled: true,
    },
  });

  if (account && !account.passwordHash && (account.auth0Sub || account.githubUserId)) {
    return {
      error:
        "This email uses Google or GitHub. Continue with that button instead.",
    };
  }

  if (!account?.passwordHash) {
    return { error: "Invalid email or password." };
  }

  const ok = await verifyPassword(password, account.passwordHash);
  if (!ok) {
    return { error: "Invalid email or password." };
  }

  try {
    await userAccess.assertUserNotBanned(account.id);
  } catch (error) {
    return {
      error:
        error instanceof userAccess.AccountBannedError
          ? error.message
          : "This account has been restricted.",
    };
  }

  if (account.totpEnabled) {
    const { setMfaPendingCookie } = await import("@/lib/security-session");
    await setMfaPendingCookie(account.id);
    const params = new URLSearchParams();
    if (returnTo) params.set("returnTo", returnTo);
    redirect(`/sign-in/2fa${params.toString() ? `?${params}` : ""}`);
  }

  const name =
    [account.firstName, account.lastName].filter(Boolean).join(" ") || email;
  const token = await appSession.createAppSessionToken({
    userId: account.id,
    email: account.emailAdress,
    name,
    picture: account.imageUrl,
    signedInWithGithub: false,
    authMethod: "password",
    sessionVersion: account.sessionVersion,
  });

  const jar = await cookies();
  jar.set(
    appSession.APP_SESSION_COOKIE,
    token,
    appSession.appSessionCookieOptions(),
  );
  redirect(returnTo || "/projects");
}
