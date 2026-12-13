import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { reissueAppSessionCookie } from "@/lib/app-session";
import { hashPassword, verifyPassword } from "@/lib/password";
import { cacheSessionVersion } from "@/lib/session-cache";
import {
  clearMfaOkCookie,
  setMfaOkCookie,
} from "@/lib/security-session";
import { bumpSessionVersion } from "@/lib/user-access";
import {
  consumeBackupCode,
  createBackupCodes,
  createTotpSecret,
  decryptTotpSecret,
  encryptTotpSecret,
  totpAuthUri,
  totpQrDataUrl,
  verifyTotpCode,
} from "@/lib/totp";
import { createTRPCRouter, protectedProcedure } from "@/server/api/trpc";

const passwordSchema = z.string().min(8).max(200);

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

export const securityRouter = createTRPCRouter({
  getAccountSecurity: protectedProcedure.query(async ({ ctx }) => {
    const userId = ctx.user.userId!;
    const user = await ctx.db.user.findUnique({
      where: { id: userId },
      select: {
        emailAdress: true,
        auth0Sub: true,
        githubUserId: true,
        passwordHash: true,
        totpEnabled: true,
        totpEnabledAt: true,
        totpBackupCodes: true,
        accountType: true,
      },
    });
    if (!user) {
      throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
    }

    const googleConnected = Boolean(
      user.auth0Sub?.startsWith("google-oauth2|"),
    );
    const auth0Connected = Boolean(user.auth0Sub) && !googleConnected;
    const backupRemaining = asStringArray(user.totpBackupCodes).length;

    return {
      email: user.emailAdress,
      accountType: user.accountType,
      googleConnected,
      auth0Connected,
      githubConnected: Boolean(user.githubUserId),
      hasPassword: Boolean(user.passwordHash),
      canAddPassword: !user.passwordHash,
      canChangePassword: Boolean(user.passwordHash),
      totpEnabled: user.totpEnabled,
      totpEnabledAt: user.totpEnabledAt,
      backupCodesRemaining: backupRemaining,
    };
  }),

  setPassword: protectedProcedure
    .input(
      z.object({
        password: passwordSchema,
        currentPassword: z.string().min(1).max(200).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.user.userId!;
      const user = await ctx.db.user.findUnique({
        where: { id: userId },
        select: { passwordHash: true, emailAdress: true },
      });
      if (!user) {
        throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
      }

      if (user.passwordHash) {
        if (!input.currentPassword) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Current password is required.",
          });
        }
        const ok = await verifyPassword(
          input.currentPassword,
          user.passwordHash,
        );
        if (!ok) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Current password is incorrect.",
          });
        }
      }

      let passwordHash: string;
      try {
        passwordHash = await hashPassword(input.password);
      } catch {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Password storage is not configured on this server.",
        });
      }

      await ctx.db.user.update({
        where: { id: userId },
        data: { passwordHash },
      });
      const sessionVersion = await bumpSessionVersion(userId);
      await reissueAppSessionCookie(sessionVersion);

      return {
        ok: true as const,
        added: !user.passwordHash,
      };
    }),

  beginTotpSetup: protectedProcedure.mutation(async ({ ctx }) => {
    const userId = ctx.user.userId!;
    const user = await ctx.db.user.findUnique({
      where: { id: userId },
      select: {
        emailAdress: true,
        totpEnabled: true,
      },
    });
    if (!user) {
      throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
    }
    if (user.totpEnabled) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Two-factor authentication is already enabled.",
      });
    }

    const secret = createTotpSecret();
    let enc: string;
    try {
      enc = encryptTotpSecret(secret, userId);
    } catch {
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "TOKEN_ENCRYPTION_KEY is required to enable authenticator apps.",
      });
    }

    await ctx.db.user.update({
      where: { id: userId },
      data: {
        totpSecretEnc: enc,
        totpEnabled: false,
        totpEnabledAt: null,
        totpBackupCodes: [],
      },
    });

    const uri = totpAuthUri(secret, user.emailAdress);
    const qrDataUrl = await totpQrDataUrl(secret, user.emailAdress);
    return {
      secret,
      uri,
      qrDataUrl,
    };
  }),

  confirmTotpSetup: protectedProcedure
    .input(z.object({ code: z.string().min(6).max(12) }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.user.userId!;
      const user = await ctx.db.user.findUnique({
        where: { id: userId },
        select: {
          totpSecretEnc: true,
          totpEnabled: true,
          sessionVersion: true,
        },
      });
      if (!user?.totpSecretEnc) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Start authenticator setup first.",
        });
      }
      if (user.totpEnabled) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Two-factor authentication is already enabled.",
        });
      }

      let secret: string;
      try {
        secret = decryptTotpSecret(user.totpSecretEnc, userId);
      } catch {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Could not read authenticator secret.",
        });
      }

      const valid = await verifyTotpCode(secret, input.code);
      if (!valid) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "That code is invalid or expired. Try a fresh one.",
        });
      }

      const { codes, hashes } = await createBackupCodes();
      await ctx.db.user.update({
        where: { id: userId },
        data: {
          totpEnabled: true,
          totpEnabledAt: new Date(),
          totpBackupCodes: hashes,
        },
      });

      await setMfaOkCookie(userId, user.sessionVersion);

      return {
        ok: true as const,
        backupCodes: codes,
      };
    }),

  disableTotp: protectedProcedure
    .input(
      z.object({
        code: z.string().min(6).max(64),
        password: z.string().min(1).max(200).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.user.userId!;
      const user = await ctx.db.user.findUnique({
        where: { id: userId },
        select: {
          totpEnabled: true,
          totpSecretEnc: true,
          totpBackupCodes: true,
          passwordHash: true,
          sessionVersion: true,
        },
      });
      if (!user?.totpEnabled || !user.totpSecretEnc) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Two-factor authentication is not enabled.",
        });
      }

      if (user.passwordHash) {
        if (!input.password) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Password is required to turn off 2FA.",
          });
        }
        const ok = await verifyPassword(input.password, user.passwordHash);
        if (!ok) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Password is incorrect.",
          });
        }
      }

      let secret: string;
      try {
        secret = decryptTotpSecret(user.totpSecretEnc, userId);
      } catch {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Could not read authenticator secret.",
        });
      }

      const totpOk = await verifyTotpCode(secret, input.code);
      const hashes = asStringArray(user.totpBackupCodes);
      const backup = totpOk
        ? null
        : await consumeBackupCode(input.code, hashes);
      if (!totpOk && !backup?.ok) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Invalid authenticator or backup code.",
        });
      }

      const updated = await ctx.db.user.update({
        where: { id: userId },
        data: {
          totpEnabled: false,
          totpEnabledAt: null,
          totpSecretEnc: null,
          totpBackupCodes: [],
          sessionVersion: { increment: 1 },
        },
        select: { sessionVersion: true },
      });
      await cacheSessionVersion(userId, updated.sessionVersion);
      await clearMfaOkCookie();
      await reissueAppSessionCookie(updated.sessionVersion);

      return { ok: true as const };
    }),

  regenerateBackupCodes: protectedProcedure
    .input(
      z.object({
        code: z.string().min(6).max(12),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.user.userId!;
      const user = await ctx.db.user.findUnique({
        where: { id: userId },
        select: {
          totpEnabled: true,
          totpSecretEnc: true,
        },
      });
      if (!user?.totpEnabled || !user.totpSecretEnc) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Enable two-factor authentication first.",
        });
      }

      let secret: string;
      try {
        secret = decryptTotpSecret(user.totpSecretEnc, userId);
      } catch {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Could not read authenticator secret.",
        });
      }

      const valid = await verifyTotpCode(secret, input.code);
      if (!valid) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "That code is invalid or expired.",
        });
      }

      const { codes, hashes } = await createBackupCodes();
      await ctx.db.user.update({
        where: { id: userId },
        data: { totpBackupCodes: hashes },
      });

      return { backupCodes: codes };
    }),
});
