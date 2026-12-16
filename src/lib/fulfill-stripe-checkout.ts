import type Stripe from "stripe";

import { fulfillByExternalId, type FulfillResult } from "@/lib/payments/fulfill";

/**
 * Adapter for legacy call sites. Prefer PaymentProvider + fulfillByExternalId.
 * Idempotent via PaymentOrder claim.
 */
export async function fulfillStripeCheckoutSession(
  session: Stripe.Checkout.Session,
  options?: { expectedUserId?: string; providerEventId?: string | null },
): Promise<FulfillResult> {
  const metadata: Record<string, string> = {};
  if (session.metadata) {
    for (const [key, value] of Object.entries(session.metadata)) {
      if (typeof value === "string") metadata[key] = value;
    }
  }

  return fulfillByExternalId({
    externalId: session.id,
    expectedUserId: options?.expectedUserId,
    providerEventId: options?.providerEventId,
    snapshot: {
      provider: "STRIPE",
      externalId: session.id,
      paid: session.payment_status === "paid",
      amountMinor: session.amount_total,
      currency: session.currency?.toLowerCase() ?? null,
      metadata,
      raw: session,
    },
  });
}

export type { FulfillResult };
