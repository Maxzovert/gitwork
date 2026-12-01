import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { getSessionUser } from "@/lib/auth0";
import {
  creditPackAmountMinor,
  currencyFromCountry,
  formatMoney,
  planAmountMinor,
} from "@/lib/billing-currency";
import { fulfillStripeCheckoutSession } from "@/lib/fulfill-stripe-checkout";
import { PLAN_ENTITLEMENTS } from "@/lib/plans";
import {
  CREDIT_PACKS,
  PLAN_PRODUCTS,
  appBaseUrl,
  getCreditPack,
  getPlanProduct,
  getStripe,
  isStripeConfigured,
} from "@/lib/stripe";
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
      const sessionUser = await getSessionUser();
      const email = sessionUser?.email?.trim() || undefined;
      const stripe = getStripe();
      const base = appBaseUrl();
      const currency = await billingCurrencyForUser(ctx.db, userId);

      if (input.kind === "credits") {
        const pack = getCreditPack(input.packId);
        if (!pack) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Unknown pack" });
        }

        const unitAmount = creditPackAmountMinor(pack.id, currency);
        const session = await stripe.checkout.sessions.create({
          mode: "payment",
          customer_email: email,
          line_items: [
            {
              quantity: 1,
              price_data: {
                currency,
                unit_amount: unitAmount,
                product_data: {
                  name: `${pack.name} — Gitwork AI credits`,
                  description: pack.description,
                },
              },
            },
          ],
          success_url: `${base}/settings?credits=success&session_id={CHECKOUT_SESSION_ID}`,
          cancel_url: `${base}/settings?credits=cancelled`,
          metadata: {
            type: "credits",
            userId,
            packId: pack.id,
            credits: String(pack.credits),
            currency,
          },
          client_reference_id: userId,
        });

        if (!session.url) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Stripe did not return a checkout URL",
          });
        }
        return { url: session.url, sessionId: session.id };
      }

      const product = getPlanProduct(input.productId);
      if (!product) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Unknown plan" });
      }

      const unitAmount = planAmountMinor(product.id, currency);
      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        customer_email: email,
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency,
              unit_amount: unitAmount,
              product_data: {
                name: product.name,
                description: product.description,
              },
            },
          },
        ],
        success_url: `${base}/settings?credits=success&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${base}/settings?credits=cancelled`,
        metadata: {
          type: "plan",
          userId,
          productId: product.id,
          plan: product.plan,
          currency,
        },
        client_reference_id: userId,
      });

      if (!session.url) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Stripe did not return a checkout URL",
        });
      }
      return { url: session.url, sessionId: session.id };
    }),

  /**
   * Dev-friendly fulfillment: when Stripe redirects back with session_id,
   * apply the purchase without waiting for webhooks (localhost can't receive them).
   * Idempotent with the webhook path.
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

      const stripe = getStripe();
      const session = await stripe.checkout.sessions.retrieve(input.sessionId);
      const result = await fulfillStripeCheckoutSession(session, {
        expectedUserId: ctx.user.userId!,
      });

      if (!result.ok) {
        const message =
          result.reason === "not_paid"
            ? "Payment is not complete yet."
            : result.reason === "user_mismatch"
              ? "This checkout belongs to a different account."
              : "Could not apply this checkout.";
        throw new TRPCError({ code: "BAD_REQUEST", message });
      }

      return result;
    }),
});
