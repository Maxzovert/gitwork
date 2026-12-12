import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { getSessionUser } from "@/lib/auth0";
import { formatMoney } from "@/lib/billing-currency";
import {
  cancelPromoSubscription,
  createPromoCheckoutSession,
  getPromoEligibility,
  getPromoPublicStatus,
} from "@/lib/promo-campaign";
import { rateLimit } from "@/lib/rate-limit";
import { isStripeConfigured } from "@/lib/stripe";
import {
  createTRPCRouter,
  protectedProcedure,
  publicProcedure,
} from "@/server/api/trpc";

export const promoRouter = createTRPCRouter({
  getPublicStatus: publicProcedure.query(async () => getPromoPublicStatus()),

  getEligibility: protectedProcedure.query(async ({ ctx }) => {
    return getPromoEligibility(ctx.user.userId!);
  }),

  getMySubscription: protectedProcedure.query(async ({ ctx }) => {
    const eligibility = await getPromoEligibility(ctx.user.userId!);
    const claim = eligibility.claim;
    if (!claim) return null;

    return {
      status: claim.status,
      slotNumber: claim.slotNumber,
      trialStartsAt: claim.trialStartsAt,
      trialEndsAt: claim.trialEndsAt,
      currentPeriodEnd: claim.currentPeriodEnd,
      cancelAtPeriodEnd: claim.cancelAtPeriodEnd,
      cancelledAt: claim.cancelledAt,
      paymentMethodBrand: claim.paymentMethodBrand,
      paymentMethodLast4: claim.paymentMethodLast4,
      nextAmountLabel: eligibility.price.priceLabel,
      nextAmountCadence: eligibility.price.cadence,
      planLabel: "Pro",
    };
  }),

  startClaim: protectedProcedure.mutation(async ({ ctx }) => {
    if (!isStripeConfigured()) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "Stripe is not configured yet.",
      });
    }

    const userId = ctx.user.userId!;
    const limited = await rateLimit({
      key: `promo-claim:${userId}`,
      limit: 5,
      windowMs: 15 * 60_000,
    });
    if (!limited.ok) {
      throw new TRPCError({
        code: "TOO_MANY_REQUESTS",
        message: "Too many claim attempts. Try again shortly.",
      });
    }

    const eligibility = await getPromoEligibility(userId);
    if (!eligibility.eligible) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: eligibility.reason ?? "You are not eligible for this offer.",
      });
    }

    try {
      const sessionUser = await getSessionUser();
      const result = await createPromoCheckoutSession({
        userId,
        email: sessionUser?.email ?? undefined,
      });
      return result;
    } catch (error) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message:
          error instanceof Error
            ? error.message
            : "Could not start promotional checkout.",
      });
    }
  }),

  cancel: protectedProcedure
    .input(z.object({ confirm: z.literal(true) }))
    .mutation(async ({ ctx }) => {
      try {
        const updated = await cancelPromoSubscription(ctx.user.userId!);
        return {
          ok: true,
          status: updated?.status,
          currentPeriodEnd: updated?.currentPeriodEnd,
          message:
            "Cancellation scheduled. You keep Pro access until the end of the free period.",
        };
      } catch (error) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            error instanceof Error
              ? error.message
              : "Could not cancel subscription.",
        });
      }
    }),

  /** Server-side price disclosure for the claim modal. */
  getOfferTerms: protectedProcedure.query(async ({ ctx }) => {
    const eligibility = await getPromoEligibility(ctx.user.userId!);
    return {
      title: eligibility.public.title,
      description: eligibility.public.description,
      trialDays: eligibility.public.trialDays,
      remaining: eligibility.public.remaining,
      maxClaims: eligibility.public.maxClaims,
      expiresAt: eligibility.public.expiresAt,
      eligible: eligibility.eligible,
      reason: eligibility.reason,
      priceLabel: eligibility.price.priceLabel,
      currency: eligibility.price.currency,
      amountMinor: eligibility.price.amountMinor,
      renewalDisclosure: `After your ${eligibility.public.trialDays}-day free month, you will be charged ${eligibility.price.priceLabel} every month unless you cancel. Cancel anytime before renewal.`,
      zeroTodayLabel: formatMoney(0, eligibility.price.currency),
    };
  }),
});
