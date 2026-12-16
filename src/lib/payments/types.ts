export type PaymentProviderName = "STRIPE" | "RAZORPAY" | "CASHFREE" | "PADDLE";

export type CreateCheckoutInput = {
  orderId: string;
  userId: string;
  email?: string;
  kind: "credits" | "plan";
  productId: string;
  productName: string;
  description: string;
  amountMinor: number;
  currency: string;
  successUrl: string;
  cancelUrl: string;
  metadata: Record<string, string>;
};

export type ProviderCheckout = {
  provider: PaymentProviderName;
  externalId: string;
  url: string;
};

export type PaymentSnapshot = {
  provider: PaymentProviderName;
  externalId: string;
  paid: boolean;
  amountMinor: number | null;
  currency: string | null;
  metadata: Record<string, string>;
  raw: unknown;
};

export type ProviderEvent =
  | {
      type: "checkout.paid";
      provider: PaymentProviderName;
      eventId: string;
      externalId: string;
      snapshot: PaymentSnapshot;
    }
  | {
      type: "ignored";
      provider: PaymentProviderName;
      eventId: string;
    };

export interface PaymentProvider {
  readonly name: PaymentProviderName;
  createCheckout(input: CreateCheckoutInput): Promise<ProviderCheckout>;
  retrievePayment(externalId: string): Promise<PaymentSnapshot>;
  verifyWebhook(rawBody: string, headers: Headers): Promise<ProviderEvent>;
}
