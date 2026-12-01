import type Stripe from "stripe";

import { applyPlanPurchase, grantCredits } from "@/lib/credits";
import { getCreditPack, getPlanProduct } from "@/lib/stripe";

export type FulfillResult =
  | {
      ok: true;
      kind: "plan";
      userId: string;
      plan: "BASIC" | "PRO";
      sessionId: string;
    }
  | {
      ok: true;
      kind: "credits";
      userId: string;
      credits: number;
      granted: number;
      balance: number;
      sessionId: string;
    }
  | {
      ok: false;
      reason:
        | "not_paid"
        | "missing_user"
        | "user_mismatch"
        | "invalid_credits"
        | "unknown_type";
      sessionId: string;
    };

/**
 * Apply credits / plan from a paid Checkout Session.
 * Idempotent via CreditTransaction.referenceId = session.id.
 */
export async function fulfillStripeCheckoutSession(
  session: Stripe.Checkout.Session,
  options?: { expectedUserId?: string },
): Promise<FulfillResult> {
  const sessionId = session.id;

  if (session.payment_status !== "paid") {
    return { ok: false, reason: "not_paid", sessionId };
  }

  const userId =
    session.metadata?.userId || session.client_reference_id || null;
  if (!userId) {
    return { ok: false, reason: "missing_user", sessionId };
  }

  if (options?.expectedUserId && options.expectedUserId !== userId) {
    return { ok: false, reason: "user_mismatch", sessionId };
  }

  const type = session.metadata?.type ?? "credits";

  if (type === "plan") {
    const productId = session.metadata?.productId;
    const product = productId ? getPlanProduct(productId) : null;
    const plan =
      product?.plan ??
      (session.metadata?.plan === "PRO" ? "PRO" : "BASIC");

    await applyPlanPurchase({
      userId,
      plan,
      referenceId: sessionId,
    });

    return { ok: true, kind: "plan", userId, plan, sessionId };
  }

  if (type !== "credits") {
    return { ok: false, reason: "unknown_type", sessionId };
  }

  const packId = session.metadata?.packId;
  const creditsFromMeta = Number(session.metadata?.credits ?? 0);
  const pack = packId ? getCreditPack(packId) : null;
  const credits = pack?.credits ?? creditsFromMeta;

  if (!credits || credits <= 0) {
    return { ok: false, reason: "invalid_credits", sessionId };
  }

  const result = await grantCredits({
    userId,
    amount: credits,
    referenceId: sessionId,
    reason: "GRANT",
  });

  return {
    ok: true,
    kind: "credits",
    userId,
    credits,
    granted: result.granted,
    balance: result.balance,
    sessionId,
  };
}
