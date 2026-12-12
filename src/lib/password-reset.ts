import { randomBytes } from "crypto";

import {
  appBaseUrl,
  escapeHtml,
  isEmailConfigured,
  sendEmail,
  transactionalEmailHtml,
} from "@/lib/email";
import { hashPassword } from "@/lib/password";
import { getRedis, REDIS_KEYS } from "@/lib/redis";
import { bumpSessionVersion } from "@/lib/user-access";
import { db } from "@/server/db";

const RESET_TTL_SECONDS = 60 * 60; // 1 hour

/** Local password, or an old Auth0 database login. Google and GitHub stay separate. */
function canResetWithPassword(user: {
  passwordHash: string | null;
  auth0Sub: string | null;
  githubUserId: string | null;
}) {
  if (user.passwordHash) return true;
  if (user.githubUserId) return false;
  return Boolean(user.auth0Sub?.startsWith("auth0|"));
}

type DemoResetPayload = {
  userId: string;
  email: string;
};

/**
 * Email/password accounts store passwordHash in Postgres. Issue a one-time
 * Redis token and email a Gitwork reset link via Resend.
 */
export async function requestDemoPasswordReset(email: string) {
  const user = await db.user.findFirst({
    where: { emailAdress: { equals: email, mode: "insensitive" } },
    select: {
      id: true,
      emailAdress: true,
      passwordHash: true,
      auth0Sub: true,
      githubUserId: true,
    },
  });

  if (!user || !canResetWithPassword(user)) {
    return { sent: false as const };
  }

  const redis = getRedis();
  if (!redis) {
    throw new Error(
      "Password reset requires Upstash Redis. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN.",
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
    subject: "Reset your Gitwork password",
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

  const passwordHash = await hashPassword(params.password);
  const existing = await db.user.findUnique({
    where: { id: payload.userId },
    select: { auth0Sub: true },
  });
  await db.user.update({
    where: { id: payload.userId },
    data: {
      passwordHash,
      // Move old Auth0 database logins onto the local password. Leave Google attached.
      ...(existing?.auth0Sub?.startsWith("auth0|") ? { auth0Sub: null } : {}),
    },
  });
  await bumpSessionVersion(payload.userId);

  await redis.del(key);
  await redis.del(REDIS_KEYS.passwordResetUser(payload.userId));

  return { email: payload.email };
}

/**
 * Sends a Gitwork reset link. Never hands the browser to Auth0.
 * Unknown emails and Google/GitHub-only accounts get the same generic success.
 */
export async function requestPasswordReset(emailRaw: string) {
  const email = emailRaw.trim().toLowerCase();
  if (!email) {
    return { ok: true as const };
  }

  await requestDemoPasswordReset(email);
  return { ok: true as const, kind: "local" as const };
}
