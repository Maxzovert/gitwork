import { NextRequest, NextResponse } from "next/server";
import type Stripe from "stripe";

import { fulfillByExternalId, getPaymentProvider } from "@/lib/payments";
import { handleStripePromoEvent } from "@/lib/payments/stripe-promo-webhooks";
import { getStripe } from "@/lib/stripe";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const payload = await req.text();
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secret || !secret.startsWith("whsec_")) {
    return NextResponse.json(
      { error: "STRIPE_WEBHOOK_SECRET is not configured" },
      { status: 500 },
    );
  }

  const signature = req.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "Missing stripe-signature" }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    const stripe = getStripe();
    event = stripe.webhooks.constructEvent(payload, signature, secret);
  } catch (error) {
    console.error("[stripe webhook] signature verify failed:", error);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  // Promotional Pro subscription lifecycle (trial → paid / cancel).
  try {
    const promo = await handleStripePromoEvent(event);
    if (promo.handled) {
      if ("ok" in promo && promo.ok === false) {
        console.error("[stripe webhook] promo handling failed", promo);
        return NextResponse.json({ error: "promo_failed" }, { status: 400 });
      }
      return NextResponse.json({ received: true, promo: true });
    }
  } catch (error) {
    console.error("[stripe webhook] promo handler error:", error);
    return NextResponse.json({ error: "promo_error" }, { status: 500 });
  }

  // Existing one-time Checkout fulfillment (credits / plan packs).
  const payments = getPaymentProvider("STRIPE");
  let providerEvent;
  try {
    providerEvent = await payments.verifyWebhook(payload, req.headers);
  } catch (error) {
    console.error("[stripe webhook] provider verify failed:", error);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  if (providerEvent.type === "ignored") {
    return NextResponse.json({ received: true });
  }

  const result = await fulfillByExternalId({
    externalId: providerEvent.externalId,
    snapshot: providerEvent.snapshot,
    providerEventId: providerEvent.eventId,
  });

  if (!result.ok) {
    if (result.reason === "not_paid") {
      return NextResponse.json({ ok: true, skipped: true });
    }
    console.error("[stripe webhook] fulfill failed", result);
    return NextResponse.json({ error: result.reason }, { status: 400 });
  }

  if (result.kind === "plan") {
    console.log(
      `[stripe webhook] applied plan ${result.plan} for ${result.userId}`,
    );
  } else {
    console.log(
      `[stripe webhook] granted ${result.granted} credits to ${result.userId} (balance ${result.balance})`,
    );
  }

  return NextResponse.json({ received: true });
}
