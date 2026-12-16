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
  listActiveOffersForUser,
  resolveCheckoutDiscount,
} from "@/lib/offers";
import {
  attachExternalId,
  createPendingOrder,
  fulfillByExternalId,
  fulfillPaidOrder,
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

const checkoutInput = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("credits"),
    packId: z.enum(["topup_10k", "topup_50k", "topup_150k"]),
    couponCode: z.string().trim().max(64).optional(),
  }),
  z.object({
    kind: z.literal("plan"),
    productId: z.enum(["pro_30d", "plus_30d", "pro_365d", "plus_365d"]),
    couponCode: z.string().trim().max(64).optional(),
  }),
]);

export const billingRouter = createTRPCRouter({
  getCatalog: protectedProcedure.query(async ({ ctx }) => {
    const userId = ctx.user.userId!;
    const currency = await billingCurrencyForUser(ctx.db, userId);
    const offers = await listActiveOffersForUser({ userId, currency });

    const planProducts = PLAN_PRODUCTS.map((product) => {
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
    });

    const packs = CREDIT_PACKS.map((pack) => {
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
    });

    return {
      configured: isStripeConfigured(),
      currency,
      offers,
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
      planProducts,
      packs,
    };
  }),

  previewCheckout: protectedProcedure
    .input(checkoutInput)
    .query(async ({ ctx, input }) => {
      const userId = ctx.user.userId!;
      const currency = await billingCurrencyForUser(ctx.db, userId);

      try {
        if (input.kind === "credits") {
          const pack = getCreditPack(input.packId);
          if (!pack) {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message: "Unknown pack",
            });
          }
          const unitAmount = creditPackAmountMinor(pack.id, currency);
          const priced = await resolveCheckoutDiscount({
            userId,
            kind: "credits",
            productId: pack.id,
            amountMinor: unitAmount,
            currency,
            couponCode: input.couponCode,
          });
          return {
            kind: "credits" as const,
            productId: pack.id,
            name: pack.name,
            currency,
            ...priced,
            originalPriceLabel: formatMoney(priced.originalAmountMinor, currency),
            priceLabel: formatMoney(priced.amountMinor, currency),
            discountLabel: priced.label || null,
          };
        }

        const product = getPlanProduct(input.productId);
        if (!product) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Unknown plan",
          });
        }
        const unitAmount = planAmountMinor(product.id, currency);
        const priced = await resolveCheckoutDiscount({
          userId,
          kind: "plan",
          productId: product.id,
          amountMinor: unitAmount,
          currency,
          couponCode: input.couponCode,
        });
        return {
          kind: "plan" as const,
          productId: product.id,
          name: product.name,
          currency,
          ...priced,
          originalPriceLabel: formatMoney(priced.originalAmountMinor, currency),
          priceLabel: formatMoney(priced.amountMinor, currency),
          discountLabel: priced.label || null,
        };
      } catch (error) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            error instanceof Error ? error.message : "Could not apply coupon",
        });
      }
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
    .input(checkoutInput)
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

      const buildDiscount = async (
        kind: "plan" | "credits",
        productId: string,
        unitAmount: number,
      ) => {
        try {
          return await resolveCheckoutDiscount({
            userId,
            kind,
            productId,
            amountMinor: unitAmount,
            currency,
            couponCode: input.couponCode,
          });
        } catch (error) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message:
              error instanceof Error
                ? error.message
                : "Could not apply coupon",
          });
        }
      };

      if (input.kind === "credits") {
        const pack = getCreditPack(input.packId);
        if (!pack) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Unknown pack" });
        }

        const unitAmount = creditPackAmountMinor(pack.id, currency);
        const priced = await buildDiscount("credits", pack.id, unitAmount);
        const order = await createPendingOrder({
          userId,
          kind: "CREDITS",
          productId: pack.id,
          amountMinor: priced.amountMinor,
          originalAmountMinor: priced.originalAmountMinor,
          discountMinor: priced.discountMinor,
          offerId: priced.source?.kind === "offer" ? priced.source.id : null,
          couponId: priced.source?.kind === "coupon" ? priced.source.id : null,
          couponCode:
            priced.source?.kind === "coupon" ? priced.source.code : null,
          currency,
          credits: pack.credits,
        });

        if (priced.amountMinor <= 0) {
          const result = await fulfillPaidOrder({
            orderId: order.id,
            externalId: `comp:${order.id}`,
            snapshot: {
              provider: "STRIPE",
              externalId: `comp:${order.id}`,
              paid: true,
              amountMinor: 0,
              currency,
              metadata: {
                orderId: order.id,
                userId,
                type: "credits",
                packId: pack.id,
              },
              raw: { complimentary: true },
            },
          });
          if (!result.ok) {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message: "Could not apply complimentary credit pack.",
            });
          }
          return {
            url: `${base}/settings?credits=success&comp=1`,
            sessionId: `comp:${order.id}`,
            complimentary: true as const,
          };
        }

        const checkout = await payments.createCheckout({
          orderId: order.id,
          userId,
          email,
          kind: "credits",
          productId: pack.id,
          productName: `${pack.name} — Gitwork AI credits`,
          description:
            priced.discountMinor > 0
              ? `${pack.description} (${priced.label})`
              : pack.description,
          amountMinor: priced.amountMinor,
          currency,
          successUrl: `${base}/settings?credits=success&session_id={CHECKOUT_SESSION_ID}`,
          cancelUrl: `${base}/settings?credits=cancelled`,
          metadata: {
            type: "credits",
            packId: pack.id,
            credits: String(pack.credits),
            currency,
            discountMinor: String(priced.discountMinor),
            ...(priced.source?.kind === "coupon"
              ? { couponCode: priced.source.code }
              : {}),
            ...(priced.source?.kind === "offer"
              ? { offerId: priced.source.id }
              : {}),
          },
        });

        await attachExternalId({
          orderId: order.id,
          externalId: checkout.externalId,
        });

        return {
          url: checkout.url,
          sessionId: checkout.externalId,
          complimentary: false as const,
        };
      }

      const product = getPlanProduct(input.productId);
      if (!product) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Unknown plan" });
      }

      const unitAmount = planAmountMinor(product.id, currency);
      const priced = await buildDiscount("plan", product.id, unitAmount);
      const order = await createPendingOrder({
        userId,
        kind: "PLAN",
        productId: product.id,
        amountMinor: priced.amountMinor,
        originalAmountMinor: priced.originalAmountMinor,
        discountMinor: priced.discountMinor,
        offerId: priced.source?.kind === "offer" ? priced.source.id : null,
        couponId: priced.source?.kind === "coupon" ? priced.source.id : null,
        couponCode:
          priced.source?.kind === "coupon" ? priced.source.code : null,
        currency,
        planTier: product.plan,
      });

      if (priced.amountMinor <= 0) {
        const result = await fulfillPaidOrder({
          orderId: order.id,
          externalId: `comp:${order.id}`,
          snapshot: {
            provider: "STRIPE",
            externalId: `comp:${order.id}`,
            paid: true,
            amountMinor: 0,
            currency,
            metadata: {
              orderId: order.id,
              userId,
              type: "plan",
              productId: product.id,
              plan: product.plan,
            },
            raw: { complimentary: true },
          },
        });
        if (!result.ok) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Could not apply complimentary plan.",
          });
        }
        return {
          url: `${base}/settings?credits=success&comp=1`,
          sessionId: `comp:${order.id}`,
          complimentary: true as const,
        };
      }

      const checkout = await payments.createCheckout({
        orderId: order.id,
        userId,
        email,
        kind: "plan",
        productId: product.id,
        productName: product.name,
        description:
          priced.discountMinor > 0
            ? `${product.description} (${priced.label})`
            : product.description,
        amountMinor: priced.amountMinor,
        currency,
        successUrl: `${base}/settings?credits=success&session_id={CHECKOUT_SESSION_ID}`,
        cancelUrl: `${base}/settings?credits=cancelled`,
        metadata: {
          type: "plan",
          productId: product.id,
          plan: product.plan,
          currency,
          discountMinor: String(priced.discountMinor),
          ...(priced.source?.kind === "coupon"
            ? { couponCode: priced.source.code }
            : {}),
          ...(priced.source?.kind === "offer"
            ? { offerId: priced.source.id }
            : {}),
        },
      });

      await attachExternalId({
        orderId: order.id,
        externalId: checkout.externalId,
      });

      return {
        url: checkout.url,
        sessionId: checkout.externalId,
        complimentary: false as const,
      };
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

      if (input.sessionId.startsWith("comp:")) {
        const orderId = input.sessionId.slice("comp:".length);
        const result = await fulfillPaidOrder({
          orderId,
          externalId: input.sessionId,
          expectedUserId: ctx.user.userId!,
          snapshot: {
            provider: "STRIPE",
            externalId: input.sessionId,
            paid: true,
            amountMinor: 0,
            currency: null,
            metadata: { orderId, userId: ctx.user.userId! },
            raw: { complimentary: true },
          },
        });
        if (!result.ok) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Could not apply complimentary checkout.",
          });
        }
        return result;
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
