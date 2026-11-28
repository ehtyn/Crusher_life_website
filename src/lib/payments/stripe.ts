import "server-only";
import Stripe from "stripe";
import { env } from "../env";
import { mapStripeEvent } from "./events";
import type { PaymentProvider } from "./types";

export function verifyAndParse(stripe: Stripe, rawBody: string, signatureHeader: string | null) {
  if (!signatureHeader) throw new Error("Missing stripe-signature header");
  const event = stripe.webhooks.constructEvent(rawBody, signatureHeader, env.stripeWebhookSecret);
  return mapStripeEvent(event);
}

export function createStripePayments(): PaymentProvider {
  const client = (): Stripe => {
    const key = env.stripeSecretKey;
    if (!key) throw new Error("STRIPE_SECRET_KEY is not set (PAYMENTS_PROVIDER=stripe)");
    return new Stripe(key);
  };
  return {
    mode: "stripe",
    async createCheckoutSession(input) {
      const stripe = client();
      const session = await stripe.checkout.sessions.create(
        {
          mode: "payment",
          customer_email: input.customerEmail,
          client_reference_id: input.orderId,
          metadata: { order_id: input.orderId, order_ref: input.orderRef },
          payment_intent_data: { metadata: { order_id: input.orderId, order_ref: input.orderRef } },
          line_items: input.lines.map((l) => ({
            quantity: l.quantity,
            price_data: { currency: "usd", unit_amount: l.unitAmountCents, product_data: { name: l.name } },
          })),
          success_url: input.successUrl,
          cancel_url: input.cancelUrl,
          expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
        },
        { idempotencyKey: `checkout-${input.orderId}` },
      );
      if (!session.url) throw new Error("Stripe returned no checkout URL");
      return { sessionId: session.id, url: session.url };
    },
    async refund({ paymentIntentId, idempotencyKey }) {
      const r = await client().refunds.create({ payment_intent: paymentIntentId }, { idempotencyKey });
      return { refundId: r.id };
    },
    async parseWebhook(rawBody, signatureHeader) {
      return verifyAndParse(client(), rawBody, signatureHeader);
    },
  };
}
