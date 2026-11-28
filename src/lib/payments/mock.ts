import "server-only";
import { randomBytes } from "node:crypto";
import Stripe from "stripe";
import { env } from "../env";
import { verifyAndParse } from "./stripe";
import type { CreateCheckoutInput, PaymentProvider } from "./types";

export interface MockSession {
  id: string;
  orderId: string;
  orderRef: string;
  lines: CreateCheckoutInput["lines"];
  totalCents: number;
  successUrl: string;
  cancelUrl: string;
}

declare global {
  var __clMockSessions: Map<string, MockSession> | undefined;
  var __clMockRefunds: { paymentIntentId: string; refundId: string; idempotencyKey: string }[] | undefined;
}

export function mockSessions(): Map<string, MockSession> {
  return (globalThis.__clMockSessions ??= new Map());
}
export function mockRefunds() {
  return (globalThis.__clMockRefunds ??= []);
}

const verifier = new Stripe("sk_test_mock");

export function createMockPayments(): PaymentProvider {
  return {
    mode: "mock",
    async createCheckoutSession(input) {
      const id = `cs_mock_${randomBytes(8).toString("hex")}`;
      mockSessions().set(id, {
        id,
        orderId: input.orderId,
        orderRef: input.orderRef,
        lines: input.lines,
        totalCents: input.lines.reduce((s, l) => s + l.unitAmountCents * l.quantity, 0),
        successUrl: input.successUrl,
        cancelUrl: input.cancelUrl,
      });
      return { sessionId: id, url: `${env.siteUrl}/dev/mock-checkout/${id}` };
    },
    async refund({ paymentIntentId, idempotencyKey }) {
      const list = mockRefunds();
      const existing = list.find((r) => r.idempotencyKey === idempotencyKey);
      if (existing) return { refundId: existing.refundId };
      const refundId = `re_mock_${list.length + 1}`;
      list.push({ paymentIntentId, refundId, idempotencyKey });
      return { refundId };
    },
    async parseWebhook(rawBody, signatureHeader) {
      return verifyAndParse(verifier, rawBody, signatureHeader);
    },
  };
}

/** Stripe-shaped checkout.session.completed payload for a mock session. */
export function buildMockCompletedEvent(session: Pick<MockSession, "id" | "orderId" | "totalCents">): string {
  const suffix = randomBytes(6).toString("hex");
  return JSON.stringify({
    id: `evt_mock_${suffix}`,
    object: "event",
    type: "checkout.session.completed",
    data: {
      object: {
        id: session.id,
        object: "checkout.session",
        client_reference_id: session.orderId,
        metadata: { order_id: session.orderId },
        payment_intent: `pi_mock_${suffix}`,
        amount_total: session.totalCents,
        payment_status: "paid",
      },
    },
  });
}

export function signMockPayload(payload: string): string {
  return Stripe.webhooks.generateTestHeaderString({ payload, secret: env.stripeWebhookSecret });
}
