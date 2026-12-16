import { NextResponse } from "next/server";

import {
  appSessionCookieOptions,
  createAppSessionToken,
  APP_SESSION_COOKIE,
} from "@/lib/app-session";
import { verifyPassword } from "@/lib/password";
import { clientIpFromHeaders, rateLimit } from "@/lib/rate-limit";
import { AccountBannedError, assertUserNotBanned } from "@/lib/user-access";
import { safeReturnTo } from "@/lib/safe-return-to";
import { setMfaPendingCookie } from "@/lib/security-session";
import { db } from "@/server/db";

export async function POST(request: Request) {
  const ip = clientIpFromHeaders(request.headers);
  const limited = await rateLimit({
    key: `demo-login:${ip}`,
    limit: 10,
    windowMs: 15 * 60_000,
  });
  if (!limited.ok) {
    return NextResponse.json(
      { error: "Too many login attempts. Try again later." },
      {
        status: 429,
        headers: {
          "Retry-After": String(Math.ceil(limited.retryAfterMs / 1000)),
        },
      },
    );
  }

  let body: { email?: string; password?: string; returnTo?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const email = body.email?.trim().toLowerCase() ?? "";
  const password = body.password ?? "";
  const returnTo = safeReturnTo(body.returnTo);

  if (!email || !password) {
    return NextResponse.json(
      { error: "Email and password are required." },
      { status: 400 },
    );
  }

  const accountLimited = await rateLimit({
    key: `demo-login-email:${email}`,
    limit: 8,
    windowMs: 15 * 60_000,
  });
  if (!accountLimited.ok) {
    return NextResponse.json(
      { error: "Too many login attempts. Try again later." },
      { status: 429 },
    );
  }

  const user = await db.user.findFirst({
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
      platformRole: true,
      sessionVersion: true,
      totpEnabled: true,
    },
  });

  if (!user?.passwordHash) {
    return NextResponse.json(
      { error: "Invalid demo credentials." },
      { status: 401 },
    );
  }

  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) {
    return NextResponse.json(
      { error: "Invalid demo credentials." },
      { status: 401 },
    );
  }

  try {
    await assertUserNotBanned(user.id);
  } catch (error) {
    const message =
      error instanceof AccountBannedError
        ? error.message
        : "This account has been restricted.";
    return NextResponse.json({ error: message }, { status: 403 });
  }

  if (user.totpEnabled) {
    await setMfaPendingCookie(user.id);
    const params = new URLSearchParams();
    if (returnTo) params.set("returnTo", returnTo);
    const next = params.toString();
    return NextResponse.json({
      ok: true,
      returnTo: `/sign-in/2fa${next ? `?${next}` : ""}`,
    });
  }

  const name =
    [user.firstName, user.lastName].filter(Boolean).join(" ") || "Demo user";
  const token = await createAppSessionToken({
    userId: user.id,
    email: user.emailAdress,
    name,
    picture: user.imageUrl,
    signedInWithGithub: false,
    authMethod: "password",
    sessionVersion: user.sessionVersion,
  });

  const response = NextResponse.json({ ok: true, returnTo });
  response.cookies.set(APP_SESSION_COOKIE, token, appSessionCookieOptions());
  return response;
}
