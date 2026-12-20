import { createHmac, timingSafeEqual } from "crypto";
import { SignJWT } from "jose/jwt/sign";
import { jwtVerify } from "jose/jwt/verify";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";

import { db } from "@/server/db";

export const GOOGLE_LINK_COOKIE = "gitwork_google_link";
export const MFA_PENDING_COOKIE = "gitwork_mfa_pending";
export const MFA_OK_COOKIE = "gitwork_mfa_ok";

function signingKey() {
  const raw =
    process.env.APP_SESSION_SECRET?.trim() ||
    process.env.AUTH0_SECRET?.trim() ||
    "";
  if (raw.length < 32) {
    throw new Error("APP_SESSION_SECRET or AUTH0_SECRET is required");
  }
  return new TextEncoder().encode(raw.slice(0, 64));
}

function cookieSecret() {
  const raw =
    process.env.APP_SESSION_SECRET?.trim() ||
    process.env.AUTH0_SECRET?.trim() ||
    "";
  if (raw.length < 32) {
    throw new Error("APP_SESSION_SECRET or AUTH0_SECRET is required");
  }
  return raw;
}

function cookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: maxAgeSeconds,
  };
}

/** Short-lived intent to attach Google (Auth0) to the signed-in password user. */
export function createGoogleLinkToken(userId: string, email: string) {
  const exp = Math.floor(Date.now() / 1000) + 10 * 60;
  const payload = `${userId}.${email.toLowerCase()}.${exp}`;
  const sig = createHmac("sha256", cookieSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function readGoogleLinkToken(token: string | undefined | null): {
  userId: string;
  email: string;
} | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 4) return null;
  const [userId, email, expRaw, sig] = parts;
  if (!userId || !email || !expRaw || !sig) return null;
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp * 1000 < Date.now()) return null;
  const payload = `${userId}.${email}.${expRaw}`;
  const expected = createHmac("sha256", cookieSecret())
    .update(payload)
    .digest("base64url");
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  } catch {
    return null;
  }
  return { userId, email: email.toLowerCase() };
}

export async function setGoogleLinkCookie(userId: string, email: string) {
  const jar = await cookies();
  jar.set(
    GOOGLE_LINK_COOKIE,
    createGoogleLinkToken(userId, email),
    cookieOptions(10 * 60),
  );
}

export async function clearGoogleLinkCookie() {
  const jar = await cookies();
  jar.delete(GOOGLE_LINK_COOKIE);
}

export async function peekGoogleLinkCookie() {
  const jar = await cookies();
  return readGoogleLinkToken(jar.get(GOOGLE_LINK_COOKIE)?.value);
}

export async function createMfaPendingToken(userId: string) {
  return await new SignJWT({ purpose: "mfa_pending" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(signingKey());
}

export async function verifyMfaPendingToken(token: string) {
  try {
    const { payload } = await jwtVerify(token, signingKey(), {
      algorithms: ["HS256"],
    });
    if (payload.purpose !== "mfa_pending") return null;
    const userId = typeof payload.sub === "string" ? payload.sub : null;
    return userId;
  } catch {
    return null;
  }
}

export async function setMfaPendingCookie(userId: string) {
  const jar = await cookies();
  jar.set(
    MFA_PENDING_COOKIE,
    await createMfaPendingToken(userId),
    cookieOptions(10 * 60),
  );
}

export async function setMfaPendingOnResponse(
  response: NextResponse,
  userId: string,
) {
  response.cookies.set(
    MFA_PENDING_COOKIE,
    await createMfaPendingToken(userId),
    cookieOptions(10 * 60),
  );
}

export async function clearMfaPendingCookie() {
  const jar = await cookies();
  jar.delete(MFA_PENDING_COOKIE);
}

export async function readMfaPendingUserId() {
  const jar = await cookies();
  const token = jar.get(MFA_PENDING_COOKIE)?.value;
  if (!token) return null;
  return verifyMfaPendingToken(token);
}

/** Marks MFA as satisfied for this account until the cookie expires. */
export async function createMfaOkToken(userId: string, sessionVersion: number) {
  return await new SignJWT({
    purpose: "mfa_ok",
    sessionVersion,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(signingKey());
}

export async function verifyMfaOkToken(
  token: string,
  userId: string,
  sessionVersion: number,
) {
  try {
    const { payload } = await jwtVerify(token, signingKey(), {
      algorithms: ["HS256"],
    });
    if (payload.purpose !== "mfa_ok") return false;
    if (payload.sub !== userId) return false;
    if (payload.sessionVersion !== sessionVersion) return false;
    return true;
  } catch {
    return false;
  }
}

export async function setMfaOkCookie(userId: string, sessionVersion: number) {
  const jar = await cookies();
  jar.set(
    MFA_OK_COOKIE,
    await createMfaOkToken(userId, sessionVersion),
    cookieOptions(60 * 60 * 24 * 30),
  );
}

export async function clearMfaOkCookie() {
  const jar = await cookies();
  jar.delete(MFA_OK_COOKIE);
}

export async function hasValidMfaOk(userId: string, sessionVersion: number) {
  const jar = await cookies();
  const token = jar.get(MFA_OK_COOKIE)?.value;
  if (!token) return false;
  return verifyMfaOkToken(token, userId, sessionVersion);
}

export class MfaRequiredError extends Error {
  constructor() {
    super("Two-factor authentication is required.");
    this.name = "MfaRequiredError";
  }
}

/** Reject the request when this account has TOTP on and this browser has not passed it. */
export async function assertMfaSatisfied(userId: string) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { totpEnabled: true, sessionVersion: true },
  });
  if (!user) {
    throw new Error("User not found");
  }
  if (!user.totpEnabled) return;
  const ok = await hasValidMfaOk(userId, user.sessionVersion);
  if (!ok) throw new MfaRequiredError();
}
