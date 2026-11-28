// Payment provider contract. PAYMENTS_PROVIDER=mock (default; no network) | stripe.
// The webhook route is the only place a payment becomes an order fulfilment.

export interface CheckoutLine {
  name: string; // shown on the Stripe page, e.g. "Mantle, 300-class cone (CL-LNR-MTL-300)"
  unitAmountCents: number;
  quantity: number;
}

export interface CreateCheckoutInput {
  orderId: string;
  orderRef: string; // "CL-1001"
  customerEmail: string;
  lines: CheckoutLine[]; // parts lines, plus "Freight" and "Tax" lines when non-zero
  successUrl: string; // absolute
  cancelUrl: string; // absolute
}

export type PaymentEvent =
  | {
      id: string; // provider event id (idempotency key for payment_events)
      type: "checkout.completed";
      sessionId: string;
      orderId: string; // from session metadata / client_reference_id
      paymentIntentId: string | null;
      amountTotalCents: number;
    }
  | { id: string; type: "checkout.expired"; sessionId: string; orderId: string }
  | { id: string; type: "ignored"; rawType: string };

export interface PaymentProvider {
  readonly mode: "mock" | "stripe";
  createCheckoutSession(input: CreateCheckoutInput): Promise<{ sessionId: string; url: string }>;
  /** Full refund of a payment. Idempotent per paymentIntentId + idempotencyKey. */
  refund(input: { paymentIntentId: string; idempotencyKey: string; reason?: string }): Promise<{ refundId: string }>;
  /** Verify the signature and parse. Throws on a bad signature. */
  parseWebhook(rawBody: string, signatureHeader: string | null): Promise<PaymentEvent>;
}
