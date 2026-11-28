// Pure mapping from Stripe webhook events to our PaymentEvent. No server-only: unit-testable.
import type Stripe from "stripe";
import type { PaymentEvent } from "./types";

function orderIdOf(s: Stripe.Checkout.Session): string | null {
  return s.client_reference_id || s.metadata?.order_id || null;
}

export function mapStripeEvent(event: Stripe.Event): PaymentEvent {
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const s = event.data.object as Stripe.Checkout.Session;
      const orderId = orderIdOf(s);
      if (!orderId || s.payment_status !== "paid") return { id: event.id, type: "ignored", rawType: event.type };
      const pi = typeof s.payment_intent === "string" ? s.payment_intent : (s.payment_intent?.id ?? null);
      return {
        id: event.id,
        type: "checkout.completed",
        sessionId: s.id,
        orderId,
        paymentIntentId: pi,
        amountTotalCents: s.amount_total ?? 0,
      };
    }
    case "checkout.session.expired": {
      const s = event.data.object as Stripe.Checkout.Session;
      const orderId = orderIdOf(s);
      if (!orderId) return { id: event.id, type: "ignored", rawType: event.type };
      return { id: event.id, type: "checkout.expired", sessionId: s.id, orderId };
    }
    default:
      return { id: event.id, type: "ignored", rawType: event.type };
  }
}
