import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { getSessionUser } from "@/lib/auth0";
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

export const billingRouter = createTRPCRouter({
  getCatalog: protectedProcedure.query(() => {
    return {
      configured: isStripeConfigured(),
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
      planProducts: PLAN_PRODUCTS.map((product) => ({
        id: product.id,
        plan: product.plan,
        name: product.name,
        amountCents: product.amountCents,
        description: product.description,
        priceLabel: `$${(product.amountCents / 100).toFixed(product.amountCents % 100 === 0 ? 0 : 2)}`,
      })),
      packs: CREDIT_PACKS.map((pack) => ({
        id: pack.id,
        name: pack.name,
        credits: pack.credits,
        amountCents: pack.amountCents,
        description: pack.description,
        priceLabel: `$${(pack.amountCents / 100).toFixed(pack.amountCents % 100 === 0 ? 0 : 2)}`,
      })),
    };
  }),

  /** @deprecated Prefer getCatalog — kept for older clients. */
  getPacks: protectedProcedure.query(() => {
    return {
      configured: isStripeConfigured(),
      packs: CREDIT_PACKS.map((pack) => ({
        id: pack.id,
        name: pack.name,
        credits: pack.credits,
        amountCents: pack.amountCents,
        description: pack.description,
        priceLabel: `$${(pack.amountCents / 100).toFixed(pack.amountCents % 100 === 0 ? 0 : 2)}`,
      })),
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

      if (input.kind === "credits") {
        const pack = getCreditPack(input.packId);
        if (!pack) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Unknown pack" });
        }

        const session = await stripe.checkout.sessions.create({
          mode: "payment",
          customer_email: email,
          line_items: [
            {
              quantity: 1,
              price_data: {
                currency: "usd",
                unit_amount: pack.amountCents,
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

      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        customer_email: email,
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: "usd",
              unit_amount: product.amountCents,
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
});
