import { hash } from "bcryptjs";
import { randomBytes } from "crypto";

import {
  appBaseUrl,
  escapeHtml,
  isEmailConfigured,
  sendEmail,
  transactionalEmailHtml,
} from "@/lib/email";
import { getRedis, REDIS_KEYS } from "@/lib/redis";
import { bumpSessionVersion } from "@/lib/user-access";
import { db } from "@/server/db";

const DB_CONNECTION =
  process.env.AUTH0_DB_CONNECTION || "Username-Password-Authentication";

const RESET_TTL_SECONDS = 60 * 60; // 1 hour

function auth0Domain() {
  return process.env.AUTH0_DOMAIN?.replace(/^https?:\/\//, "").replace(
    /\/$/,
    "",
  );
}

function clientId() {
  return process.env.AUTH0_CLIENT_ID?.trim();
}

/** Auth0 Database users — Auth0 sends the reset email. */
export async function requestAuth0PasswordReset(email: string) {
  const domain = auth0Domain();
  const id = clientId();
  if (!domain || !id) {
    throw new Error("Auth0 is not configured");
  }

  const res = await fetch(`https://${domain}/dbconnections/change_password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: id,
      email,
      connection: DB_CONNECTION,
    }),
  });

  // Auth0 returns 200 with a message even when the user may not exist.
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      description?: string;
      message?: string;
    } | null;
    throw new Error(
      body?.description || body?.message || "Could not start password reset",
    );
  }
}

type DemoResetPayload = {
  userId: string;
  email: string;
};

/**
 * Demo accounts store passwordHash in Postgres. Issue a one-time Redis token
 * and email a Gitwork reset link via Resend.
 */
export async function requestDemoPasswordReset(email: string) {
  const user = await db.user.findFirst({
    where: {
      emailAdress: { equals: email, mode: "insensitive" },
      accountType: "DEMO",
      passwordHash: { not: null },
    },
    select: { id: true, emailAdress: true },
  });

  if (!user) {
    return { sent: false as const };
  }

  const redis = getRedis();
  if (!redis) {
    throw new Error(
      "Password reset for demo accounts requires Upstash Redis. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN.",
    );
  }

  if (!isEmailConfigured()) {
    throw new Error(
      "Email is not configured. Set RESEND_API_KEY and EMAIL_FROM.",
    );
  }

  const token = randomBytes(32).toString("base64url");
  const payload: DemoResetPayload = {
    userId: user.id,
    email: user.emailAdress,
  };

  // Invalidate any previous token for this user.
  const previous = await redis.get<string>(REDIS_KEYS.passwordResetUser(user.id));
  if (previous) {
    await redis.del(REDIS_KEYS.passwordReset(previous));
  }

  await redis.set(REDIS_KEYS.passwordReset(token), payload, {
    ex: RESET_TTL_SECONDS,
  });
  await redis.set(REDIS_KEYS.passwordResetUser(user.id), token, {
    ex: RESET_TTL_SECONDS,
  });

  const resetUrl = `${appBaseUrl()}/reset-password?token=${encodeURIComponent(token)}`;
  await sendEmail({
    to: user.emailAdress,
    subject: "Reset your Gitwork demo password",
    html: transactionalEmailHtml({
      title: "Reset your password",
      body: `<p>We received a request to reset the password for <strong>${escapeHtml(user.emailAdress)}</strong>.</p>
             <p>This link expires in 1 hour. If you did not request it, you can ignore this email.</p>`,
      ctaLabel: "Choose a new password",
      ctaUrl: resetUrl,
    }),
    text: `Reset your Gitwork password: ${resetUrl}`,
  });

  return { sent: true as const };
}

export async function peekDemoResetToken(token: string) {
  const redis = getRedis();
  if (!redis || !token) return null;
  return redis.get<DemoResetPayload>(REDIS_KEYS.passwordReset(token));
}

export async function completeDemoPasswordReset(params: {
  token: string;
  password: string;
}) {
  if (params.password.length < 8) {
    throw new Error("Password must be at least 8 characters.");
  }

  const redis = getRedis();
  if (!redis) {
    throw new Error("Redis is required to complete this reset.");
  }

  const key = REDIS_KEYS.passwordReset(params.token);
  const payload = await redis.get<DemoResetPayload>(key);
  if (!payload?.userId) {
    throw new Error("This reset link is invalid or has expired.");
  }

  const passwordHash = await hash(params.password, 12);
  await db.user.update({
    where: { id: payload.userId },
    data: { passwordHash },
  });
  await bumpSessionVersion(payload.userId);

  await redis.del(key);
  await redis.del(REDIS_KEYS.passwordResetUser(payload.userId));

  return { email: payload.email };
}

/**
 * Unified request: try demo reset when applicable, always attempt Auth0 for
 * database users. Caller should return a generic success message.
 */
export async function requestPasswordReset(emailRaw: string) {
  const email = emailRaw.trim().toLowerCase();
  if (!email) {
    return { ok: true as const };
  }

  const demo = await db.user.findFirst({
    where: {
      emailAdress: { equals: email, mode: "insensitive" },
      accountType: "DEMO",
      passwordHash: { not: null },
    },
    select: { id: true },
  });

  if (demo) {
    await requestDemoPasswordReset(email);
    return { ok: true as const, kind: "demo" as const };
  }

  // Auth0 DB users (and unknown emails): trigger Auth0 email when configured.
  try {
    await requestAuth0PasswordReset(email);
  } catch (error) {
    // Do not reveal whether the email exists.
    console.error("[password-reset] Auth0 request failed:", error);
  }

  return { ok: true as const, kind: "auth0" as const };
}
