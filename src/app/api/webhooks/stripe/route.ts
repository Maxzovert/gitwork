import { NextRequest, NextResponse } from "next/server";
import type Stripe from "stripe";

import { fulfillStripeCheckoutSession } from "@/lib/fulfill-stripe-checkout";
import { getStripe } from "@/lib/stripe";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secret || !secret.startsWith("whsec_")) {
    console.error(
      "[stripe webhook] STRIPE_WEBHOOK_SECRET must be a whsec_… signing secret (from Stripe CLI `stripe listen` or Dashboard → Webhooks). A pk_/sk_ key will not work.",
    );
    return NextResponse.json(
      { error: "Webhook not configured" },
      { status: 500 },
    );
  }

  const signature = req.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  const payload = await req.text();
  const stripe = getStripe();

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(payload, signature, secret);
  } catch (error) {
    console.error("[stripe webhook] signature verify failed:", error);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    const result = await fulfillStripeCheckoutSession(session);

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
  }

  return NextResponse.json({ received: true });
}
