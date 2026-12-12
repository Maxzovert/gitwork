import { Prisma } from "@prisma/client";
import * as Sentry from "@sentry/nextjs";

import { getSessionUser, type SessionUser } from "@/lib/auth0";
import { isPasswordOnlyAccount } from "@/lib/password";
import {
  clearGoogleLinkCookie,
  peekGoogleLinkCookie,
} from "@/lib/security-session";
import { AccountBannedError, assertUserNotBanned } from "@/lib/user-access";
import { db } from "@/server/db";

const PASSWORD_ACCOUNT_ERROR =
  "This email uses a password. Sign in with email and password instead of Google or GitHub.";

async function allowPasswordGoogleLink(
  userId: string,
  email: string | null | undefined,
) {
  const link = await peekGoogleLinkCookie();
  if (!link) return false;
  if (link.userId !== userId) return false;
  if (!email || link.email !== email.trim().toLowerCase()) return false;
  return true;
}

function splitName(user: SessionUser) {
  const given = user.given_name?.trim() || null;
  const family = user.family_name?.trim() || null;
  if (given || family) {
    return { firstName: given, lastName: family };
  }
  const parts = (user.name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return { firstName: null, lastName: null };
  }
  return {
    firstName: parts[0] ?? null,
    lastName: parts.length > 1 ? parts.slice(1).join(" ") : null,
  };
}

export async function ensureDbUser(options?: { refreshProfile?: boolean }) {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    throw new Error("User not authenticated");
  }

  // Prefer raw Auth0 sub for linking; fall back to resolved userId.
  const auth0Sub = sessionUser.auth0Sub ?? null;
  const sessionKey = auth0Sub ?? sessionUser.userId;

  try {
    // Already linked: id matches session, or auth0Sub column matches.
    const existing = await db.user.findFirst({
      where: {
        OR: [
          { id: sessionUser.userId },
          ...(auth0Sub
            ? [{ auth0Sub }, { id: auth0Sub }]
            : [{ id: sessionKey }]),
        ],
      },
      select: {
        id: true,
        auth0Sub: true,
        passwordHash: true,
        githubUserId: true,
      },
    });

    const sessionEmail = sessionUser.email?.trim().toLowerCase() ?? null;

    if (existing && isPasswordOnlyAccount(existing) && auth0Sub) {
      const linking = await allowPasswordGoogleLink(existing.id, sessionEmail);
      if (!linking) {
        throw new Error(PASSWORD_ACCOUNT_ERROR);
      }
      await assertUserNotBanned(existing.id);
      if (sessionEmail && existing.id) {
        await db.user.update({
          where: { id: existing.id },
          data: { auth0Sub },
        });
        await clearGoogleLinkCookie();
        return existing.id;
      }
      throw new Error(PASSWORD_ACCOUNT_ERROR);
    }

    if (existing && !options?.refreshProfile) {
      await assertUserNotBanned(existing.id);
      if (auth0Sub && existing.auth0Sub !== auth0Sub) {
        await db.user.update({
          where: { id: existing.id },
          data: { auth0Sub },
        });
      }
      return existing.id;
    }

    const email = sessionUser.email?.trim();
    if (!email) {
      throw new Error(
        "Your Google account did not share an email. Allow email access and try again.",
      );
    }

    // Require an explicit verified claim before email-based Auth0 linking.
    // (GitHub-native sessions set emailVerified=true after verified-email OAuth.)
    if (auth0Sub && sessionUser.emailVerified !== true) {
      throw new Error(
        "Verify your email address before continuing. Check your inbox, then sign in again.",
      );
    }

    const { firstName, lastName } = splitName(sessionUser);
    const profile = {
      emailAdress: email,
      imageUrl: sessionUser.picture,
      firstName,
      lastName,
    };

    if (existing) {
      await assertUserNotBanned(existing.id);
      await db.user.update({
        where: { id: existing.id },
        data: {
          ...profile,
          ...(auth0Sub ? { auth0Sub } : {}),
        },
      });
      return existing.id;
    }

    // Same verified email → same person (GitHub-first, or Auth0 issued a new `sub`).
    const byEmail = await db.user.findUnique({
      where: { emailAdress: email },
      select: {
        id: true,
        auth0Sub: true,
        passwordHash: true,
        githubUserId: true,
      },
    });

    if (byEmail && isPasswordOnlyAccount(byEmail)) {
      const linking = await allowPasswordGoogleLink(byEmail.id, email);
      if (!linking) {
        throw new Error(PASSWORD_ACCOUNT_ERROR);
      }
      await assertUserNotBanned(byEmail.id);
      await db.user.update({
        where: { id: byEmail.id },
        data: {
          ...profile,
          ...(auth0Sub ? { auth0Sub } : {}),
        },
      });
      await clearGoogleLinkCookie();
      return byEmail.id;
    }

    if (byEmail) {
      if (
        auth0Sub &&
        byEmail.auth0Sub &&
        byEmail.auth0Sub !== auth0Sub
      ) {
        console.warn(
          `[ensureDbUser] Re-linking email ${email} from ${byEmail.auth0Sub} → ${auth0Sub}`,
        );
        // Free the unique auth0Sub if an orphan row somehow holds the new sub.
        await db.user.updateMany({
          where: {
            auth0Sub,
            id: { not: byEmail.id },
          },
          data: { auth0Sub: null },
        });
      }

      await assertUserNotBanned(byEmail.id);
      await db.user.update({
        where: { id: byEmail.id },
        data: {
          ...profile,
          ...(auth0Sub ? { auth0Sub } : {}),
        },
      });
      return byEmail.id;
    }

    const createId = auth0Sub ?? sessionUser.userId;

    try {
      await db.user.create({
        data: {
          id: createId,
          ...profile,
          ...(auth0Sub ? { auth0Sub } : {}),
        },
      });
      return createId;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        const again = await db.user.findUnique({
          where: { emailAdress: email },
          select: {
            id: true,
            auth0Sub: true,
            passwordHash: true,
            githubUserId: true,
          },
        });
        if (again && isPasswordOnlyAccount(again)) {
          throw new Error(PASSWORD_ACCOUNT_ERROR);
        }
        if (again) {
          await assertUserNotBanned(again.id);
          await db.user.update({
            where: { id: again.id },
            data: {
              ...profile,
              ...(auth0Sub ? { auth0Sub } : {}),
            },
          });
          return again.id;
        }
      }
      throw error;
    }
  } catch (error) {
    if (!(error instanceof AccountBannedError)) {
      Sentry.captureException(error, {
        tags: { scope: "ensureDbUser" },
        extra: {
          sessionKey,
          auth0Sub,
          refreshProfile: options?.refreshProfile ?? false,
        },
      });
    }
    throw error;
  }
}
