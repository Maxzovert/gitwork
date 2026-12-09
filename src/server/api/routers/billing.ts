import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { getSessionUser } from "@/lib/auth0";
import {
  creditPackAmountMinor,
  currencyFromCountry,
  formatMoney,
  planAmountMinor,
} from "@/lib/billing-currency";
import {
  attachExternalId,
  createPendingOrder,
  fulfillByExternalId,
} from "@/lib/payments";
import { getPaymentProvider } from "@/lib/payments";
import { PLAN_ENTITLEMENTS } from "@/lib/plans";
import {
  CREDIT_PACKS,
  PLAN_PRODUCTS,
  appBaseUrl,
  getCreditPack,
  getPlanProduct,
  isStripeConfigured,
} from "@/lib/stripe";
import { rateLimit } from "@/lib/rate-limit";
import { createTRPCRouter, protectedProcedure } from "@/server/api/trpc";

async function billingCurrencyForUser(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: { user: { findUnique: (args: any) => Promise<any> } },
  userId: string,
) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { preferredCountry: true },
  });
  return currencyFromCountry(
    user?.preferredCountry as string | null | undefined,
  );
}

export const billingRouter = createTRPCRouter({
  getCatalog: protectedProcedure.query(async ({ ctx }) => {
    const currency = await billingCurrencyForUser(ctx.db, ctx.user.userId!);
    return {
      configured: isStripeConfigured(),
      currency,
      plans: Object.values(PLAN_ENTITLEMENTS).map((plan) => ({
        id: plan.id,
        label: plan.label,
        credits: plan.credits,
        maxFilesPerProject: plan.maxFilesPerProject,
        maxCommitsShown: plan.maxCommitsShown,
        seats: plan.seats,
        qa: plan.qa,
        fileReferences: plan.fileReferences,
        meetings: plan.meetings,
        prDigest: plan.prDigest,
      })),
      planProducts: PLAN_PRODUCTS.map((product) => {
        const amountCents = planAmountMinor(product.id, currency);
        return {
          id: product.id,
          plan: product.plan,
          name: product.name,
          amountCents,
          currency,
          description: product.description,
          priceLabel: formatMoney(amountCents, currency),
        };
      }),
      packs: CREDIT_PACKS.map((pack) => {
        const amountCents = creditPackAmountMinor(pack.id, currency);
        return {
          id: pack.id,
          name: pack.name,
          credits: pack.credits,
          amountCents,
          currency,
          description: pack.description,
          priceLabel: formatMoney(amountCents, currency),
        };
      }),
    };
  }),

  /** @deprecated Prefer getCatalog — kept for older clients. */
  getPacks: protectedProcedure.query(async ({ ctx }) => {
    const currency = await billingCurrencyForUser(ctx.db, ctx.user.userId!);
    return {
      configured: isStripeConfigured(),
      currency,
      packs: CREDIT_PACKS.map((pack) => {
        const amountCents = creditPackAmountMinor(pack.id, currency);
        return {
          id: pack.id,
          name: pack.name,
          credits: pack.credits,
          amountCents,
          currency,
          description: pack.description,
          priceLabel: formatMoney(amountCents, currency),
        };
      }),
    };
  }),

  createCheckoutSession: protectedProcedure
    .input(
      z.discriminatedUnion("kind", [
        z.object({
          kind: z.literal("credits"),
          packId: z.enum(["topup_10k", "topup_50k", "topup_150k"]),
        }),
        z.object({
          kind: z.literal("plan"),
          productId: z.enum(["pro_30d", "plus_30d"]),
        }),
      ]),
    )
    .mutation(async ({ ctx, input }) => {
      if (!isStripeConfigured()) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message:
            "Stripe is not configured yet. Add STRIPE_SECRET_KEY to your environment.",
        });
      }

      const userId = ctx.user.userId!;
      const checkoutLimited = await rateLimit({
        key: `checkout:${userId}`,
        limit: 10,
        windowMs: 15 * 60_000,
      });
      if (!checkoutLimited.ok) {
        throw new TRPCError({
          code: "TOO_MANY_REQUESTS",
          message: "Too many checkout attempts. Try again shortly.",
        });
      }

      const sessionUser = await getSessionUser();
      const email = sessionUser?.email?.trim() || undefined;
      const payments = getPaymentProvider("STRIPE");
      const base = appBaseUrl();
      const currency = await billingCurrencyForUser(ctx.db, userId);

      if (input.kind === "credits") {
        const pack = getCreditPack(input.packId);
        if (!pack) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Unknown pack" });
        }

        const unitAmount = creditPackAmountMinor(pack.id, currency);
        const order = await createPendingOrder({
          userId,
          kind: "CREDITS",
          productId: pack.id,
          amountMinor: unitAmount,
          currency,
          credits: pack.credits,
        });

        const checkout = await payments.createCheckout({
          orderId: order.id,
          userId,
          email,
          kind: "credits",
          productId: pack.id,
          productName: `${pack.name} — Gitwork AI credits`,
          description: pack.description,
          amountMinor: unitAmount,
          currency,
          successUrl: `${base}/settings?credits=success&session_id={CHECKOUT_SESSION_ID}`,
          cancelUrl: `${base}/settings?credits=cancelled`,
          metadata: {
            type: "credits",
            packId: pack.id,
            credits: String(pack.credits),
            currency,
          },
        });

        await attachExternalId({
          orderId: order.id,
          externalId: checkout.externalId,
        });

        return { url: checkout.url, sessionId: checkout.externalId };
      }

      const product = getPlanProduct(input.productId);
      if (!product) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Unknown plan" });
      }

      const unitAmount = planAmountMinor(product.id, currency);
      const order = await createPendingOrder({
        userId,
        kind: "PLAN",
        productId: product.id,
        amountMinor: unitAmount,
        currency,
        planTier: product.plan,
      });

      const checkout = await payments.createCheckout({
        orderId: order.id,
        userId,
        email,
        kind: "plan",
        productId: product.id,
        productName: product.name,
        description: product.description,
        amountMinor: unitAmount,
        currency,
        successUrl: `${base}/settings?credits=success&session_id={CHECKOUT_SESSION_ID}`,
        cancelUrl: `${base}/settings?credits=cancelled`,
        metadata: {
          type: "plan",
          productId: product.id,
          plan: product.plan,
          currency,
        },
      });

      await attachExternalId({
        orderId: order.id,
        externalId: checkout.externalId,
      });

      return { url: checkout.url, sessionId: checkout.externalId };
    }),

  /**
   * Fulfill after Stripe redirect. Idempotent with webhooks via PaymentOrder claim.
   */
  confirmCheckoutSession: protectedProcedure
    .input(z.object({ sessionId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      if (!isStripeConfigured()) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Stripe is not configured.",
        });
      }

      const payments = getPaymentProvider("STRIPE");
      const snapshot = await payments.retrievePayment(input.sessionId);
      const result = await fulfillByExternalId({
        externalId: input.sessionId,
        snapshot,
        expectedUserId: ctx.user.userId!,
      });

      if (!result.ok) {
        const message =
          result.reason === "not_paid"
            ? "Payment is not complete yet."
            : result.reason === "user_mismatch"
              ? "This checkout belongs to a different account."
              : result.reason === "amount_mismatch"
                ? "Payment amount did not match the order."
                : "Could not apply this checkout.";
        throw new TRPCError({ code: "BAD_REQUEST", message });
      }

      return result;
    }),
});
