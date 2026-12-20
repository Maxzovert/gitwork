import { SignJWT } from "jose/jwt/sign";
import { jwtVerify } from "jose/jwt/verify";
import { cookies } from "next/headers";
import type { NextRequest, NextResponse } from "next/server";

import { safeReturnTo } from "@/lib/safe-return-to";

export const APP_SESSION_COOKIE = "gitwork_session";
const APP_OAUTH_STATE_COOKIE = "gitwork_gh_oauth";

export type AppSessionPayload = {
  userId: string;
  email: string;
  name?: string | null;
  picture?: string | null;
  /** True when this session was established via direct GitHub OAuth login. */
  signedInWithGithub: boolean;
  /** Which login issued this JWT. Google stays on the Auth0 session, not this cookie. */
  authMethod?: "password" | "github";
  /** Must match User.sessionVersion or the JWT is rejected. */
  sessionVersion?: number;
};

export type GithubOauthState = {
  state: string;
  intent: "login" | "connect";
  returnTo: string;
};

function sessionSecretKey() {
  const raw =
    process.env.APP_SESSION_SECRET?.trim() ||
    process.env.AUTH0_SECRET?.trim() ||
    "";
  if (!raw) {
    throw new Error(
      "APP_SESSION_SECRET or AUTH0_SECRET is required for app sessions",
    );
  }
  if (raw.length < 32) {
    throw new Error(
      "APP_SESSION_SECRET (or AUTH0_SECRET) must be at least 32 characters",
    );
  }
  // Prefer a dedicated APP_SESSION_SECRET in production so Auth0 cookie
  // encryption and app-session JWT signing do not share one key.
  return new TextEncoder().encode(raw.slice(0, 64));
}

export async function createAppSessionToken(
  payload: AppSessionPayload,
): Promise<string> {
  return await new SignJWT({
    email: payload.email,
    name: payload.name ?? null,
    picture: payload.picture ?? null,
    signedInWithGithub: payload.signedInWithGithub,
    authMethod: payload.authMethod ?? null,
    sessionVersion: payload.sessionVersion ?? 0,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.userId)
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(sessionSecretKey());
}

export async function verifyAppSessionToken(
  token: string,
): Promise<AppSessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, sessionSecretKey(), {
      algorithms: ["HS256"],
    });
    const userId = typeof payload.sub === "string" ? payload.sub : null;
    const email = typeof payload.email === "string" ? payload.email : null;
    if (!userId || !email) return null;
    return {
      userId,
      email,
      name: typeof payload.name === "string" ? payload.name : null,
      picture: typeof payload.picture === "string" ? payload.picture : null,
      signedInWithGithub: Boolean(payload.signedInWithGithub),
      authMethod:
        payload.authMethod === "password" || payload.authMethod === "github"
          ? payload.authMethod
          : undefined,
      sessionVersion:
        typeof payload.sessionVersion === "number" ? payload.sessionVersion : 0,
    };
  } catch {
    return null;
  }
}

export function appSessionCookieOptions(maxAgeSeconds = 60 * 60 * 24 * 30) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: maxAgeSeconds,
  };
}

export async function setAppSessionCookie(
  response: NextResponse,
  payload: AppSessionPayload,
) {
  const token = await createAppSessionToken(payload);
  response.cookies.set(APP_SESSION_COOKIE, token, appSessionCookieOptions());
}

export function clearAppSessionCookie(response: NextResponse) {
  response.cookies.set(APP_SESSION_COOKIE, "", {
    ...appSessionCookieOptions(0),
    maxAge: 0,
  });
}

/** Keep this browser signed in after a session-version bump. Other browsers stay revoked. */
export async function reissueAppSessionCookie(sessionVersion: number) {
  const session = await readAppSessionFromCookies();
  if (!session) return;
  const token = await createAppSessionToken({
    ...session,
    sessionVersion,
  });
  const jar = await cookies();
  jar.set(APP_SESSION_COOKIE, token, appSessionCookieOptions());
}

export async function readAppSessionFromCookies(): Promise<AppSessionPayload | null> {
  try {
    const jar = await cookies();
    const token = jar.get(APP_SESSION_COOKIE)?.value;
    if (!token) return null;
    return await verifyAppSessionToken(token);
  } catch {
    return null;
  }
}

export async function readAppSessionFromRequest(
  request: NextRequest,
): Promise<AppSessionPayload | null> {
  const token = request.cookies.get(APP_SESSION_COOKIE)?.value;
  if (!token) return null;
  return await verifyAppSessionToken(token);
}

export async function createOauthStateToken(
  state: GithubOauthState,
): Promise<string> {
  return await new SignJWT({
    intent: state.intent,
    returnTo: state.returnTo,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(state.state)
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(sessionSecretKey());
}

export async function verifyOauthStateToken(
  token: string,
  expectedState: string,
): Promise<GithubOauthState | null> {
  try {
    const { payload } = await jwtVerify(token, sessionSecretKey(), {
      algorithms: ["HS256"],
    });
    if (payload.sub !== expectedState) return null;
    const intent = payload.intent === "connect" ? "connect" : "login";
    const returnTo =
      typeof payload.returnTo === "string"
        ? safeReturnTo(payload.returnTo)
        : "/sync-user";
    return { state: expectedState, intent, returnTo };
  } catch {
    return null;
  }
}

export { APP_OAUTH_STATE_COOKIE };
