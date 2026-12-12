import type Stripe from "stripe";

import {
  activatePromoFromCheckout,
  markPromoCheckoutFailed,
  syncPromoSubscription,
} from "@/lib/promo-campaign";
import { getStripe } from "@/lib/stripe";
import {
  invoiceSubscriptionId,
  subscriptionPeriodEnd,
  subscriptionTrialEnd,
} from "@/lib/stripe-subscription";

async function paymentMethodSummary(subscription: Stripe.Subscription) {
  const stripe = getStripe();
  const pmId =
    typeof subscription.default_payment_method === "string"
      ? subscription.default_payment_method
      : subscription.default_payment_method?.id;
  if (!pmId) return { brand: null as string | null, last4: null as string | null };
  try {
    const pm = await stripe.paymentMethods.retrieve(pmId);
    return {
      brand: pm.card?.brand ?? null,
      last4: pm.card?.last4 ?? null,
    };
  } catch {
    return { brand: null, last4: null };
  }
}

export async function handleStripePromoEvent(event: Stripe.Event) {
  if (
    event.type === "checkout.session.completed" ||
    event.type === "checkout.session.async_payment_succeeded"
  ) {
    const session = event.data.object as Stripe.Checkout.Session;
    if (session.metadata?.type !== "promo_pro") {
      return { handled: false as const };
    }

    const subscriptionId =
      typeof session.subscription === "string"
        ? session.subscription
        : session.subscription?.id;
    if (!subscriptionId) {
      await markPromoCheckoutFailed(
        session.id,
        "Checkout completed without a subscription id.",
      );
      return { handled: true as const, ok: false as const };
    }

    const stripe = getStripe();
    const subscription = await stripe.subscriptions.retrieve(subscriptionId);
    const pm = await paymentMethodSummary(subscription);

    const result = await activatePromoFromCheckout({
      sessionId: session.id,
      subscriptionId,
      customerId:
        typeof session.customer === "string"
          ? session.customer
          : session.customer?.id ?? null,
      paymentMethodBrand: pm.brand,
      paymentMethodLast4: pm.last4,
      trialEnd: subscriptionTrialEnd(subscription),
      currentPeriodEnd: subscriptionPeriodEnd(subscription),
    });

    return { handled: true as const, ok: result.ok, result };
  }

  if (event.type === "checkout.session.expired") {
    const session = event.data.object as Stripe.Checkout.Session;
    if (session.metadata?.type === "promo_pro") {
      await markPromoCheckoutFailed(session.id, "Checkout session expired.");
      return { handled: true as const, ok: true as const };
    }
    return { handled: false as const };
  }

  if (
    event.type === "customer.subscription.updated" ||
    event.type === "customer.subscription.deleted"
  ) {
    const subscription = event.data.object as Stripe.Subscription;
    if (subscription.metadata?.type !== "promo_pro") {
      return { handled: false as const };
    }
    const pm = await paymentMethodSummary(subscription);
    await syncPromoSubscription({
      subscriptionId: subscription.id,
      status: subscription.status,
      cancelAtPeriodEnd: subscription.cancel_at_period_end,
      trialEnd: subscriptionTrialEnd(subscription),
      currentPeriodEnd: subscriptionPeriodEnd(subscription),
      paymentMethodBrand: pm.brand,
      paymentMethodLast4: pm.last4,
    });
    return { handled: true as const, ok: true as const };
  }

  if (event.type === "invoice.paid") {
    const invoice = event.data.object as Stripe.Invoice;
    const subscriptionId = invoiceSubscriptionId(invoice);
    if (!subscriptionId) return { handled: false as const };

    const stripe = getStripe();
    const subscription = await stripe.subscriptions.retrieve(subscriptionId);
    if (subscription.metadata?.type !== "promo_pro") {
      return { handled: false as const };
    }

    const pm = await paymentMethodSummary(subscription);
    await syncPromoSubscription({
      subscriptionId: subscription.id,
      status: subscription.status,
      cancelAtPeriodEnd: subscription.cancel_at_period_end,
      trialEnd: subscriptionTrialEnd(subscription),
      currentPeriodEnd: subscriptionPeriodEnd(subscription),
      paymentMethodBrand: pm.brand,
      paymentMethodLast4: pm.last4,
    });
    return { handled: true as const, ok: true as const };
  }

  return { handled: false as const };
}
