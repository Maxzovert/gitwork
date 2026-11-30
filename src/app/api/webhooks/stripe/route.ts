import { NextRequest, NextResponse } from "next/server";
import type Stripe from "stripe";

import { applyPlanPurchase, grantCredits } from "@/lib/credits";
import { getCreditPack, getPlanProduct, getStripe } from "@/lib/stripe";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secret) {
    console.error("[stripe webhook] STRIPE_WEBHOOK_SECRET is not set");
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
    if (session.payment_status !== "paid") {
      return NextResponse.json({ ok: true, skipped: true });
    }

    const userId =
      session.metadata?.userId || session.client_reference_id || null;
    if (!userId) {
      return NextResponse.json({ error: "Missing userId" }, { status: 400 });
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
        referenceId: session.id,
      });
      console.log(`[stripe webhook] applied plan ${plan} for ${userId}`);
      return NextResponse.json({ received: true });
    }

    const packId = session.metadata?.packId;
    const creditsFromMeta = Number(session.metadata?.credits ?? 0);
    const pack = packId ? getCreditPack(packId) : null;
    const credits = pack?.credits ?? creditsFromMeta;

    if (!credits || credits <= 0) {
      console.error("[stripe webhook] missing credits", {
        sessionId: session.id,
        metadata: session.metadata,
      });
      return NextResponse.json({ error: "Invalid session metadata" }, { status: 400 });
    }

    const result = await grantCredits({
      userId,
      amount: credits,
      referenceId: session.id,
      reason: "GRANT",
    });

    console.log(
      `[stripe webhook] granted ${result.granted} credits to ${userId} (balance ${result.balance})`,
    );
  }

  return NextResponse.json({ received: true });
}
