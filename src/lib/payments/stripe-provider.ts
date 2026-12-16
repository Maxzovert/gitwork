import type Stripe from "stripe";

import { getStripe } from "@/lib/stripe";
import type {
  CreateCheckoutInput,
  PaymentProvider,
  PaymentSnapshot,
  ProviderCheckout,
  ProviderEvent,
} from "@/lib/payments/types";

function metadataRecord(
  metadata: Stripe.Metadata | null | undefined,
): Record<string, string> {
  if (!metadata) return {};
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (typeof value === "string") out[key] = value;
  }
  return out;
}

function snapshotFromSession(session: Stripe.Checkout.Session): PaymentSnapshot {
  return {
    provider: "STRIPE",
    externalId: session.id,
    paid: session.payment_status === "paid",
    amountMinor: session.amount_total,
    currency: session.currency?.toLowerCase() ?? null,
    metadata: metadataRecord(session.metadata),
    raw: session,
  };
}

export const stripePaymentProvider: PaymentProvider = {
  name: "STRIPE",

  async createCheckout(input: CreateCheckoutInput): Promise<ProviderCheckout> {
    const stripe = getStripe();
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      customer_email: input.email,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: input.currency,
            unit_amount: input.amountMinor,
            product_data: {
              name: input.productName,
              description: input.description,
            },
          },
        },
      ],
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
      metadata: {
        ...input.metadata,
        orderId: input.orderId,
        userId: input.userId,
      },
      client_reference_id: input.userId,
    });

    if (!session.url) {
      throw new Error("Stripe did not return a checkout URL");
    }

    return {
      provider: "STRIPE",
      externalId: session.id,
      url: session.url,
    };
  },

  async retrievePayment(externalId: string): Promise<PaymentSnapshot> {
    const stripe = getStripe();
    const session = await stripe.checkout.sessions.retrieve(externalId);
    return snapshotFromSession(session);
  },

  async verifyWebhook(rawBody: string, headers: Headers): Promise<ProviderEvent> {
    const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
    if (!secret || !secret.startsWith("whsec_")) {
      throw new Error("STRIPE_WEBHOOK_SECRET is not configured");
    }

    const signature = headers.get("stripe-signature");
    if (!signature) {
      throw new Error("Missing stripe-signature");
    }

    const stripe = getStripe();
    const event = stripe.webhooks.constructEvent(rawBody, signature, secret);

    if (
      event.type === "checkout.session.completed" ||
      event.type === "checkout.session.async_payment_succeeded"
    ) {
      const session = event.data.object as Stripe.Checkout.Session;
      return {
        type: "checkout.paid",
        provider: "STRIPE",
        eventId: event.id,
        externalId: session.id,
        snapshot: snapshotFromSession(session),
      };
    }

    return {
      type: "ignored",
      provider: "STRIPE",
      eventId: event.id,
    };
  },
};
