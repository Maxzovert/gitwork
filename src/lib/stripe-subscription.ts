import type Stripe from "stripe";

/** Newer Stripe typings moved period bounds onto subscription items. */
export function subscriptionPeriodEnd(
  subscription: Stripe.Subscription,
): Date | null {
  const fromItem = subscription.items?.data?.[0]?.current_period_end;
  if (typeof fromItem === "number") return new Date(fromItem * 1000);

  const legacy = (subscription as unknown as { current_period_end?: number })
    .current_period_end;
  if (typeof legacy === "number") return new Date(legacy * 1000);
  return null;
}

export function subscriptionTrialEnd(
  subscription: Stripe.Subscription,
): Date | null {
  return subscription.trial_end
    ? new Date(subscription.trial_end * 1000)
    : null;
}

export function invoiceSubscriptionId(
  invoice: Stripe.Invoice,
): string | null {
  const legacy = (invoice as unknown as { subscription?: string | { id: string } | null })
    .subscription;
  if (typeof legacy === "string") return legacy;
  if (legacy && typeof legacy === "object" && "id" in legacy) return legacy.id;

  const parent = (
    invoice as unknown as {
      parent?: {
        subscription_details?: { subscription?: string | { id: string } | null };
      } | null;
    }
  ).parent;
  const details = parent?.subscription_details?.subscription;
  if (typeof details === "string") return details;
  if (details && typeof details === "object" && "id" in details) return details.id;
  return null;
}
