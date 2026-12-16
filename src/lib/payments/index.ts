import { stripePaymentProvider } from "@/lib/payments/stripe-provider";
import type { PaymentProvider, PaymentProviderName } from "@/lib/payments/types";

export * from "@/lib/payments/types";
export { stripePaymentProvider } from "@/lib/payments/stripe-provider";
export {
  attachExternalId,
  createPendingOrder,
  fulfillPaidOrder,
  fulfillByExternalId,
} from "@/lib/payments/fulfill";

const providers: Record<PaymentProviderName, PaymentProvider | null> = {
  STRIPE: stripePaymentProvider,
  RAZORPAY: null,
  CASHFREE: null,
  PADDLE: null,
};

export function getPaymentProvider(
  name: PaymentProviderName = "STRIPE",
): PaymentProvider {
  const provider = providers[name];
  if (!provider) {
    throw new Error(`Payment provider ${name} is not configured`);
  }
  return provider;
}
