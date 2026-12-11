import { NextResponse, type NextRequest } from "next/server";

import { getSessionUser } from "@/lib/auth0";
import { setGoogleLinkCookie } from "@/lib/security-session";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";

/**
 * Start Auth0 Google login while keeping the current account, so Google can be
 * attached as an additional sign-in method.
 */
export async function GET(request: NextRequest) {
  const base =
    process.env.APP_BASE_URL?.trim() ||
    process.env.APP_URL?.trim() ||
    request.nextUrl.origin;

  try {
    const session = await getSessionUser();
    if (!session?.userId) {
      return NextResponse.redirect(
        `${base}/sign-in?redirect_url=${encodeURIComponent("/settings?tab=security")}`,
      );
    }

    const user = await db.user.findUnique({
      where: { id: session.userId },
      select: {
        id: true,
        emailAdress: true,
        auth0Sub: true,
      },
    });
    if (!user) {
      return NextResponse.redirect(`${base}/sign-in`);
    }

    if (user.auth0Sub?.startsWith("google-oauth2|")) {
      return NextResponse.redirect(
        `${base}/settings?tab=security&google=already`,
      );
    }

    await setGoogleLinkCookie(user.id, user.emailAdress);

    const returnTo = `${base}/sync-user?google=linked`;
    const login = new URL("/auth/login", base);
    login.searchParams.set("returnTo", returnTo);
    login.searchParams.set("connection", "google-oauth2");
    login.searchParams.set("prompt", "login");
    return NextResponse.redirect(login);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not start Google connect";
    return NextResponse.redirect(
      `${base}/settings?tab=security&error=${encodeURIComponent(message)}`,
    );
  }
}
