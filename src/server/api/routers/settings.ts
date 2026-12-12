import { z } from "zod";
import { TRPCError } from "@trpc/server";
import type { PrismaClient } from "@prisma/client";

import {
  BILLING_COUNTRIES,
  currencyFromCountry,
  normalizeCountryCode,
} from "@/lib/billing-currency";
import { createTRPCRouter, protectedProcedure } from "@/server/api/trpc";
import { createGithubClient } from "@/lib/github-auth";
import {
  CURRENT_TOKEN_KEY_VERSION,
  decryptSecretCompat,
  encryptSecret,
  tokenLastFour,
} from "@/lib/token-crypto";

const countryCodes = BILLING_COUNTRIES.map((c) => c.code) as [
  string,
  ...string[],
];

const notificationSchema = z.object({
  emailNotifications: z.boolean(),
  productUpdates: z.boolean(),
  commitDigest: z.boolean(),
  meetingAlerts: z.boolean(),
  indexingAlerts: z.boolean(),
});

const tokenProviderSchema = z.enum([
  "GITHUB",
  "GEMINI",
  "ASSEMBLYAI",
  "CUSTOM",
]);

const defaultSettings = {
  emailNotifications: true,
  productUpdates: false,
  commitDigest: true,
  meetingAlerts: true,
  indexingAlerts: true,
};

export const settingsRouter = createTRPCRouter({
  getProfile: protectedProcedure.query(async ({ ctx }) => {
    const userId = ctx.user.userId!;
    const { getUserBilling } = await import("@/lib/credits");
    const billing = await getUserBilling(userId);
    const user = await ctx.db.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        emailAdress: true,
        firstName: true,
        lastName: true,
        imageUrl: true,
        githubUserId: true,
        auth0Sub: true,
        passwordHash: true,
        accountType: true,
        credits: true,
        plan: true,
        preferredCountry: true,
      },
    });
    if (!user) return null;
    const name =
      [user.firstName, user.lastName].filter(Boolean).join(" ") || null;
    const preferredCountry = normalizeCountryCode(user.preferredCountry);
    const authProviders: string[] = [];
    if (user.auth0Sub?.startsWith("google-oauth2|")) authProviders.push("Google");
    else if (user.auth0Sub) authProviders.push("Auth0");
    if (user.githubUserId) authProviders.push("GitHub");
    if (user.passwordHash) {
      authProviders.push(user.accountType === "DEMO" ? "Demo" : "Email");
    } else if (user.accountType === "DEMO") {
      authProviders.push("Demo");
    }
    return {
      id: user.id,
      email: user.emailAdress,
      firstName: user.firstName,
      lastName: user.lastName,
      name,
      picture: user.imageUrl,
      githubUserId: user.githubUserId,
      googleConnected: Boolean(user.auth0Sub?.startsWith("google-oauth2|")),
      hasPassword: Boolean(user.passwordHash),
      accountType: user.accountType,
      authProviders,
      /** Name/email/avatar sync from the identity provider — not editable here. */
      profileEditable: false,
      credits: billing.balance,
      plan: billing.plan,
      creditPeriodEndsAt: billing.creditPeriodEndsAt,
      preferredCountry,
      billingCurrency: currencyFromCountry(preferredCountry),
      countries: BILLING_COUNTRIES,
    };
  }),

  updateProfile: protectedProcedure
    .input(
      z.object({
        preferredCountry: z.enum(countryCodes),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.user.userId!;
      const preferredCountry = normalizeCountryCode(input.preferredCountry);
      if (!preferredCountry) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Unsupported country",
        });
      }
      const user = await ctx.db.user.update({
        where: { id: userId },
        data: { preferredCountry },
        select: { preferredCountry: true },
      });
      return {
        preferredCountry: user.preferredCountry,
        billingCurrency: currencyFromCountry(user.preferredCountry),
      };
    }),

  getCredits: protectedProcedure.query(async ({ ctx }) => {
    const userId = ctx.user.userId!;
    const { getUserBilling } = await import("@/lib/credits");
    const billing = await getUserBilling(userId);
    const transactions = await ctx.db.creditTransaction.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: {
        id: true,
        createdAt: true,
        amount: true,
        balanceAfter: true,
        reason: true,
        projectId: true,
        referenceId: true,
      },
    });

    const days = 14;
    const dayKey = (d: Date) => {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      return `${y}-${m}-${day}`;
    };

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const startOfMonth = new Date(
      startOfToday.getFullYear(),
      startOfToday.getMonth(),
      1,
    );

    const since = new Date(startOfToday);
    since.setDate(since.getDate() - (days - 1));

    const monthStart =
      startOfMonth.getTime() < since.getTime() ? startOfMonth : since;

    const spendRows = await ctx.db.creditTransaction.findMany({
      where: {
        userId,
        createdAt: { gte: monthStart },
        amount: { lt: 0 },
      },
      select: { createdAt: true, amount: true, reason: true },
      orderBy: { createdAt: "asc" },
    });

    const spendByDayMap = new Map<string, number>();
    for (let i = 0; i < days; i++) {
      const day = new Date(since);
      day.setDate(since.getDate() + i);
      spendByDayMap.set(dayKey(day), 0);
    }

    let spentToday = 0;
    let requestsToday = 0;
    let spentThisMonth = 0;
    let requestsThisMonth = 0;
    const byReason = new Map<
      string,
      { reason: string; requests: number; credits: number }
    >();

    for (const row of spendRows) {
      const spent = Math.abs(row.amount);
      const key = dayKey(row.createdAt);
      if (spendByDayMap.has(key)) {
        spendByDayMap.set(key, (spendByDayMap.get(key) ?? 0) + spent);
      }

      if (row.createdAt >= startOfMonth) {
        spentThisMonth += spent;
        requestsThisMonth += 1;
      }
      if (row.createdAt >= startOfToday) {
        spentToday += spent;
        requestsToday += 1;
      }

      if (row.createdAt >= since) {
        const current = byReason.get(row.reason) ?? {
          reason: row.reason,
          requests: 0,
          credits: 0,
        };
        current.requests += 1;
        current.credits += spent;
        byReason.set(row.reason, current);
      }
    }

    const spendByDay = [...spendByDayMap.entries()].map(([date, spent]) => ({
      date,
      spent,
    }));

    const spendByOperation = [...byReason.values()]
      .map((row) => ({
        ...row,
        avgCredits:
          row.requests > 0 ? Math.round(row.credits / row.requests) : 0,
      }))
      .sort((a, b) => b.credits - a.credits);

    const spentLast14Days = spendByDay.reduce((sum, d) => sum + d.spent, 0);
    const requestsLast14Days = spendByOperation.reduce(
      (sum, row) => sum + row.requests,
      0,
    );

    return {
      balance: billing.balance,
      plan: billing.plan,
      creditPeriodEndsAt: billing.creditPeriodEndsAt,
      entitlements: billing.entitlements,
      transactions,
      spendByDay,
      costDashboard: {
        spentToday,
        requestsToday,
        spentThisMonth,
        requestsThisMonth,
        spentLast14Days,
        requestsLast14Days,
        avgCreditsPerRequest:
          requestsLast14Days > 0
            ? Math.round(spentLast14Days / requestsLast14Days)
            : 0,
        spendByOperation,
      },
    };
  }),

  getSettings: protectedProcedure.query(async ({ ctx }) => {
    const userId = ctx.user.userId!;
    const existing = await ctx.db.userSettings.findUnique({
      where: { userId },
    });
    if (existing) {
      return {
        emailNotifications: existing.emailNotifications,
        productUpdates: existing.productUpdates,
        commitDigest: existing.commitDigest,
        meetingAlerts: existing.meetingAlerts,
        indexingAlerts: existing.indexingAlerts,
      };
    }
    return defaultSettings;
  }),

  updateSettings: protectedProcedure
    .input(notificationSchema)
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.user.userId!;
      return await ctx.db.userSettings.upsert({
        where: { userId },
        create: { userId, ...input },
        update: input,
      });
    }),

  listTokens: protectedProcedure.query(async ({ ctx }) => {
    return await ctx.db.userApiToken.findMany({
      where: { userId: ctx.user.userId! },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        provider: true,
        lastFour: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }),

  addToken: protectedProcedure
    .input(
      z.object({
        name: z.string().trim().min(1).max(80),
        provider: tokenProviderSchema,
        token: z.string().trim().min(8).max(4000),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.user.userId!;
      let githubLogin: string | null = null;

      if (input.provider === "GITHUB") {
        try {
          const client = createGithubClient(input.token);
          const { data } = await client.rest.users.getAuthenticated();
          githubLogin = data.login;
          // Scope header is present for classic OAuth/PAT; fine-grained omit it.
          const scopes = client.request as unknown as { headers?: Headers };
          void scopes;
        } catch {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message:
              "GitHub rejected this token. Check that it is valid and not expired or revoked.",
          });
        }
      }

      let encrypted;
      try {
        encrypted = encryptSecret(input.token, {
          userId,
          provider: input.provider,
        });
      } catch (error) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message:
            error instanceof Error
              ? error.message
              : "Failed to encrypt token. Check TOKEN_ENCRYPTION_KEY.",
        });
      }

      return await ctx.db.userApiToken.create({
        data: {
          userId,
          name: input.name,
          provider: input.provider,
          lastFour: tokenLastFour(input.token),
          ciphertext: encrypted.ciphertext,
          iv: encrypted.iv,
          authTag: encrypted.authTag,
          keyVersion: encrypted.keyVersion ?? CURRENT_TOKEN_KEY_VERSION,
          githubLogin,
        },
        select: {
          id: true,
          name: true,
          provider: true,
          lastFour: true,
          createdAt: true,
          updatedAt: true,
        },
      });
    }),

  deleteToken: protectedProcedure
    .input(z.object({ tokenId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.user.userId!;
      const existing = await ctx.db.userApiToken.findFirst({
        where: { id: input.tokenId, userId },
        select: { id: true },
      });
      if (!existing) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Token not found",
        });
      }
      await ctx.db.userApiToken.delete({ where: { id: existing.id } });
      return { ok: true as const };
    }),
});

/** Decrypt the newest GitHub PAT stored for a user (server-side only). */
export async function getStoredGithubPat(
  db: PrismaClient,
  userId: string,
) {
  const row = await db.userApiToken.findFirst({
    where: { userId, provider: "GITHUB" },
    orderBy: { updatedAt: "desc" },
    select: { ciphertext: true, iv: true, authTag: true },
  });
  if (!row) return null;
  try {
    return decryptSecretCompat(
      {
        ciphertext: row.ciphertext,
        iv: row.iv,
        authTag: row.authTag,
      },
      { userId, provider: "GITHUB" },
    );
  } catch {
    return null;
  }
}
