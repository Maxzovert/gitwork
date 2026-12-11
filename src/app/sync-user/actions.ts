"use server";

import { getSessionUser } from "@/lib/auth0";
import { ensureDbUser } from "@/lib/ensure-user";
import { ensureGithubConnectionToken } from "@/lib/github-auth";
import {
  hasValidMfaOk,
  setMfaPendingCookie,
} from "@/lib/security-session";
import { db } from "@/server/db";

export type SyncUserResult = {
  redirect: string;
  error?: string;
};

export async function completeUserSync(options?: {
  googleLinked?: boolean;
}): Promise<SyncUserResult> {
  try {
    const sessionUser = await getSessionUser();
    if (!sessionUser?.userId) {
      return { redirect: "/sign-in", error: "Not signed in" };
    }

    const userId = await ensureDbUser();

    if (sessionUser.signedInWithGithub) {
      await ensureGithubConnectionToken(userId);
    }

    if (options?.googleLinked) {
      return {
        redirect: "/settings?tab=security&google=linked",
      };
    }

    const security = await db.user.findUnique({
      where: { id: userId },
      select: { totpEnabled: true, sessionVersion: true },
    });
    if (security?.totpEnabled) {
      const ok = await hasValidMfaOk(userId, security.sessionVersion);
      if (!ok) {
        await setMfaPendingCookie(userId);
        return { redirect: "/sign-in/2fa?returnTo=/projects" };
      }
    }

    const projectCount = await db.userToProject.count({
      where: {
        userId,
        project: { deletedAt: null },
      },
    });

    return {
      redirect: projectCount > 0 ? "/projects" : "/create",
    };
  } catch (error) {
    console.error("[completeUserSync]", error);
    const message =
      error instanceof Error ? error.message : "Failed to sync your account";
    return { redirect: "/sign-in", error: message };
  }
}
