import Stripe from "stripe";
import { describe, expect, it } from "vitest";
import { mapStripeEvent } from "@/lib/payments/events";
import { createMockPayments, buildMockCompletedEvent, signMockPayload } from "@/lib/payments/mock";

describe("mock payments", () => {
  const session = { id: "cs_mock_abc", orderId: "11111111-1111-4111-8111-111111111111", totalCents: 12345 };

  it("round-trips a signed completed event through parseWebhook", async () => {
    const payload = buildMockCompletedEvent(session);
    const ev = await createMockPayments().parseWebhook(payload, signMockPayload(payload));
    expect(ev).toMatchObject({ type: "checkout.completed", sessionId: "cs_mock_abc", orderId: session.orderId, amountTotalCents: 12345 });
    if (ev.type === "checkout.completed") expect(ev.paymentIntentId).toMatch(/^pi_mock_/);
    expect(ev.id).toMatch(/^evt_mock_/);
  });

  it("throws on a tampered body or missing signature", async () => {
    const payload = buildMockCompletedEvent(session);
    const sig = signMockPayload(payload);
    await expect(createMockPayments().parseWebhook(payload + " ", sig)).rejects.toThrow();
    await expect(createMockPayments().parseWebhook(payload, null)).rejects.toThrow();
  });

  it("refund is idempotent per key", async () => {
    const p = createMockPayments();
    const a = await p.refund({ paymentIntentId: "pi_1", idempotencyKey: "k1" });
    const b = await p.refund({ paymentIntentId: "pi_1", idempotencyKey: "k1" });
    expect(a.refundId).toBe(b.refundId);
  });
});

function ev(type: string, object: Record<string, unknown>): Stripe.Event {
  return { id: "evt_1", type, data: { object } } as unknown as Stripe.Event;
}

describe("mapStripeEvent", () => {
  const base = { id: "cs_1", object: "checkout.session", client_reference_id: "ord-1", payment_intent: "pi_1", amount_total: 500 };
  it("maps paid completion and async success", () => {
    for (const t of ["checkout.session.completed", "checkout.session.async_payment_succeeded"]) {
      expect(mapStripeEvent(ev(t, { ...base, payment_status: "paid" }))).toMatchObject({ type: "checkout.completed", orderId: "ord-1", paymentIntentId: "pi_1" });
    }
  });
  it("ignores unpaid completion and unknown types", () => {
    expect(mapStripeEvent(ev("checkout.session.completed", { ...base, payment_status: "unpaid" })).type).toBe("ignored");
    expect(mapStripeEvent(ev("charge.refunded", base)).type).toBe("ignored");
  });
  it("maps expiry, falling back to metadata order id", () => {
    expect(mapStripeEvent(ev("checkout.session.expired", { id: "cs_1", metadata: { order_id: "ord-2" } }))).toMatchObject({ type: "checkout.expired", orderId: "ord-2" });
  });
});
