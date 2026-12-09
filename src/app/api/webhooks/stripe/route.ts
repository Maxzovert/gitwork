import { NextRequest, NextResponse } from "next/server";

import { fulfillByExternalId, getPaymentProvider } from "@/lib/payments";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const payments = getPaymentProvider("STRIPE");
  const payload = await req.text();

  let event;
  try {
    event = await payments.verifyWebhook(payload, req.headers);
  } catch (error) {
    console.error("[stripe webhook] signature verify failed:", error);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  if (event.type === "ignored") {
    return NextResponse.json({ received: true });
  }

  const result = await fulfillByExternalId({
    externalId: event.externalId,
    snapshot: event.snapshot,
    providerEventId: event.eventId,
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
