"use server";

import { compare } from "bcryptjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import {
  APP_SESSION_COOKIE,
  appSessionCookieOptions,
  createAppSessionToken,
} from "@/lib/app-session";
import { rateLimit } from "@/lib/rate-limit";
import { safeReturnTo } from "@/lib/safe-return-to";
import { AccountBannedError, assertUserNotBanned } from "@/lib/user-access";
import { db } from "@/server/db";

const DB_CONNECTION =
  process.env.AUTH0_DB_CONNECTION || "Username-Password-Authentication";

function auth0Domain() {
  const domain = process.env.AUTH0_DOMAIN?.replace(/^https?:\/\//, "").replace(
    /\/$/,
    "",
  );
  if (!domain) throw new Error("AUTH0_DOMAIN is not configured");
  return domain;
}

function clientId() {
  const id = process.env.AUTH0_CLIENT_ID;
  if (!id) throw new Error("AUTH0_CLIENT_ID is not configured");
  return id;
}

export type AuthActionState = {
  error?: string;
  ok?: boolean;
};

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

  try {
    const res = await fetch(`https://${auth0Domain()}/dbconnections/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: clientId(),
        email,
        password,
        connection: DB_CONNECTION,
        name: name || undefined,
      }),
    });

    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as {
        description?: string;
        message?: string;
        code?: string;
      } | null;
      if (body?.code === "user_exists" || /exist/i.test(body?.description ?? "")) {
        return {
          error: "An account with this email already exists. Sign in instead.",
        };
      }
      return {
        error:
          body?.description ||
          body?.message ||
          "Could not create your account. Check Auth0 Database connection is enabled.",
      };
    }
  } catch {
    return { error: "Could not reach Auth0. Try again in a moment." };
  }

  const params = new URLSearchParams({
    returnTo,
    login_hint: email,
    prompt: "login",
    screen_hint: "login",
  });
  redirect(`/auth/login?${params.toString()}`);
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

  const limited = await rateLimit({
    key: `email-login:${email}`,
    limit: 10,
    windowMs: 15 * 60_000,
  });
  if (!limited.ok) {
    return { error: "Too many sign-in attempts. Try again later." };
  }

  // Demo accounts use the same form — local password hash, app session cookie.
  const demo = await db.user.findFirst({
    where: {
      emailAdress: { equals: email, mode: "insensitive" },
      accountType: "DEMO",
    },
    select: {
      id: true,
      emailAdress: true,
      firstName: true,
      lastName: true,
      imageUrl: true,
      passwordHash: true,
      sessionVersion: true,
    },
  });

  if (demo?.passwordHash) {
    const ok = await compare(password, demo.passwordHash);
    if (!ok) {
      return { error: "Invalid email or password." };
    }

    try {
      await assertUserNotBanned(demo.id);
    } catch (error) {
      return {
        error:
          error instanceof AccountBannedError
            ? error.message
            : "This account has been restricted.",
      };
    }

    const name =
      [demo.firstName, demo.lastName].filter(Boolean).join(" ") || "Demo user";
    const token = await createAppSessionToken({
      userId: demo.id,
      email: demo.emailAdress,
      name,
      picture: demo.imageUrl,
      signedInWithGithub: false,
      sessionVersion: demo.sessionVersion,
    });

    const jar = await cookies();
    jar.set(APP_SESSION_COOKIE, token, appSessionCookieOptions());
    redirect(returnTo || "/projects");
  }

  // Auth0 Database / Universal Login for regular email accounts.
  const params = new URLSearchParams({
    returnTo,
    login_hint: email,
    prompt: "login",
  });
  redirect(`/auth/login?${params.toString()}`);
}
