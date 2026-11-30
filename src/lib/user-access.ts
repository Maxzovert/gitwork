import type { BanStatus } from "@prisma/client";

import { db } from "@/server/db";

export class AccountBannedError extends Error {
  constructor(
    public readonly banStatus: BanStatus,
    public readonly banExpiresAt: Date | null,
    message?: string,
  ) {
    super(
      message ??
        "This account has been restricted. Contact support if you think this is a mistake.",
    );
    this.name = "AccountBannedError";
  }
}

/**
 * Clears expired temporary bans, then throws if the user is still restricted.
 */
export async function assertUserNotBanned(userId: string) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      banStatus: true,
      banExpiresAt: true,
      banReason: true,
    },
  });
  if (!user) return null;

  if (
    user.banStatus === "TEMP_BANNED" &&
    user.banExpiresAt &&
    user.banExpiresAt.getTime() <= Date.now()
  ) {
    await db.user.update({
      where: { id: userId },
      data: {
        banStatus: "NONE",
        banReason: null,
        bannedAt: null,
        banExpiresAt: null,
      },
    });
    return { banStatus: "NONE" as const, banExpiresAt: null, banReason: null };
  }

  if (user.banStatus !== "NONE") {
    const detail =
      user.banStatus === "TEMP_BANNED" && user.banExpiresAt
        ? ` Temporary restriction until ${user.banExpiresAt.toISOString()}.`
        : user.banStatus === "PERMANENT"
          ? " This account is permanently banned."
          : " This account is blocked.";
    throw new AccountBannedError(
      user.banStatus,
      user.banExpiresAt,
      `This account has been restricted.${detail}`,
    );
  }

  return user;
}
