import { NextResponse, type NextRequest } from "next/server";

import { getSessionUser } from "@/lib/auth0";
import { safeReturnTo } from "@/lib/safe-return-to";
import {
  hasValidMfaOk,
  setMfaPendingOnResponse,
} from "@/lib/security-session";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";

function appOrigin(request: NextRequest) {
  return (
    process.env.APP_BASE_URL?.trim() ||
    process.env.APP_URL?.trim() ||
    request.nextUrl.origin
  );
}

/**
 * Starts the MFA challenge from a Route Handler so the pending cookie can be
 * written. Server Components cannot call cookies().set().
 */
export async function GET(request: NextRequest) {
  const origin = appOrigin(request);
  const returnTo = safeReturnTo(
    request.nextUrl.searchParams.get("returnTo"),
    "/dashboard",
  );

  const sessionUser = await getSessionUser();
  if (!sessionUser?.userId) {
    const signIn = new URL("/sign-in", origin);
    signIn.searchParams.set("redirect_url", returnTo);
    return NextResponse.redirect(signIn);
  }

  const user = await db.user.findUnique({
    where: { id: sessionUser.userId },
    select: { totpEnabled: true, sessionVersion: true },
  });
  if (!user?.totpEnabled) {
    return NextResponse.redirect(new URL(returnTo, origin));
  }

  if (await hasValidMfaOk(sessionUser.userId, user.sessionVersion)) {
    return NextResponse.redirect(new URL(returnTo, origin));
  }

  const challenge = new URL("/sign-in/2fa", origin);
  challenge.searchParams.set("returnTo", returnTo);
  const response = NextResponse.redirect(challenge);
  await setMfaPendingOnResponse(response, sessionUser.userId);
  return response;
}
