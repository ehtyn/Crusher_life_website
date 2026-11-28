// Checkout + fulfilment against a fresh database (crusher_life_t_checkout), fake Acrium, mock payments.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const DB = "crusher_life_t_checkout";
const BASE = process.env.DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/postgres";
const adminUrl = new URL(BASE);
adminUrl.pathname = "/postgres";
const testUrl = new URL(BASE);
testUrl.pathname = `/${DB}`;

type Mods = {
  withService: typeof import("@/lib/db").withService;
  getPool: typeof import("@/lib/db").getPool;
  q1: typeof import("@/lib/db").q1;
  quoteCart: typeof import("@/lib/checkout/quote").quoteCart;
  createPendingOrder: typeof import("@/lib/checkout/create-order").createPendingOrder;
  attachCheckoutSession: typeof import("@/lib/checkout/create-order").attachCheckoutSession;
  stripeLines: typeof import("@/lib/checkout/create-order").stripeLines;
  fulfilOrder: typeof import("@/lib/fulfilment").fulfilOrder;
  retryPendingFulfilment: typeof import("@/lib/fulfilment").retryPendingFulfilment;
  getPayments: typeof import("@/lib/payments").getPayments;
  mockRefunds: typeof import("@/lib/payments/mock").mockRefunds;
  buildMockCompletedEvent: typeof import("@/lib/payments/mock").buildMockCompletedEvent;
  signMockPayload: typeof import("@/lib/payments/mock").signMockPayload;
  fakeAcriumControls: typeof import("@/lib/acrium/fake").fakeAcriumControls;
  webhook: typeof import("@/app/api/stripe/webhook/route").POST;
};
let m: Mods;
let user: import("@/lib/types").SessionUser;
const SKU = "CL-LNR-MTL-300";

async function newOrder(qty = 2) {
  const cart = { lines: [{ sku: SKU, quantity: qty }], customerOrderNumber: "PO-77", customerNote: "dock 3", region: null };
  const { quote } = await m.quoteCart(user, cart);
  expect(quote.problems).toEqual([]);
  const order = await m.createPendingOrder(user, quote, { customerOrderNumber: "PO-77", customerNote: "dock 3" });
  const session = await m.getPayments().createCheckoutSession({
    orderId: order.id, orderRef: order.ref, customerEmail: user.email, lines: m.stripeLines(quote),
    successUrl: "http://x/s", cancelUrl: "http://x/c",
  });
  await m.attachCheckoutSession(order.id, session.sessionId);
  return { order, quote, session };
}

async function row(id: string) {
  return m.withService((db) => m.q1<Record<string, unknown>>(db, "select * from public.orders where id = $1", [id]));
}

beforeAll(async () => {
  const admin = new Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  await admin.query("select pg_terminate_backend(pid) from pg_stat_activity where datname = $1", [DB]);
  await admin.query(`drop database if exists "${DB}"`);
  await admin.query(`create database "${DB}"`);
  await admin.end();
  const db = new Client({ connectionString: testUrl.toString() });
  await db.connect();
  const root = path.resolve(__dirname, "..", "..", "supabase");
  await db.query(readFileSync(path.join(root, "local", "auth_shim.sql"), "utf8"));
  for (const f of readdirSync(path.join(root, "migrations")).filter((x) => x.endsWith(".sql")).sort()) {
    await db.query(readFileSync(path.join(root, "migrations", f), "utf8"));
  }
  await db.end();

  process.env.DATABASE_URL = testUrl.toString();
  process.env.ACRIUM_MODE = "fake";
  process.env.PAYMENTS_PROVIDER = "mock";
  const dbm = await import("@/lib/db");
  const { createLocalUser } = await import("@/lib/auth/local");
  m = {
    withService: dbm.withService,
    getPool: dbm.getPool,
    q1: dbm.q1,
    ...(await import("@/lib/checkout/quote")),
    ...(await import("@/lib/checkout/create-order")),
    ...(await import("@/lib/fulfilment")),
    ...(await import("@/lib/payments")),
    ...(await import("@/lib/payments/mock")),
    ...(await import("@/lib/acrium/fake")),
    webhook: (await import("@/app/api/stripe/webhook/route")).POST,
  } as Mods;
  const userId = await m.withService(async (c) => {
    const id = await createLocalUser(c, { email: "buyer@test.test", password: "x-pass-12345", fullName: "Test Buyer" });
    const ws = await c.query<{ id: string }>("insert into public.workspaces (name, owner_id) values ('Test Quarry', $1) returning id", [id]);
    await c.query("insert into public.workspace_members (workspace_id, user_id, role, accepted_at) values ($1, $2, 'owner', now())", [ws.rows[0]!.id, id]);
    await c.query(
      `insert into public.products (sku, name, price_cents, quantity, category, kind, slug)
       values ($1, 'Mantle, 300-class cone', 6840, 4, 'Part: Liners', 'part', 'mantle-300')`,
      [SKU],
    );
    return { id, ws: ws.rows[0]!.id };
  });
  user = {
    id: userId.id, email: "buyer@test.test", fullName: "Test Buyer", isAdmin: false, workspaceId: userId.ws,
    workspaceName: "Test Quarry", workspaceRole: "owner", taxExempt: false, defaultRegion: null,
  };
});

beforeEach(() => {
  m.fakeAcriumControls().reset();
  m.mockRefunds().length = 0;
});

afterAll(async () => {
  await m?.getPool().end();
  const admin = new Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  await admin.query("select pg_terminate_backend(pid) from pg_stat_activity where datname = $1", [DB]);
  await admin.query(`drop database if exists "${DB}"`);
  await admin.end();
});

describe("checkout", () => {
  it("stripe lines equal the order total and the order stores references", async () => {
    const { order, quote } = await newOrder(3);
    const sum = m.stripeLines(quote).reduce((s, l) => s + l.unitAmountCents * l.quantity, 0);
    const r = await row(order.id);
    expect(sum).toBe(r!.total_cents);
    expect(r!.status).toBe("pending_payment");
    expect(r!.customer_order_number).toBe("PO-77");
  });

  it("fulfils: confirmed, acrium id, stock decremented", async () => {
    const { order, session } = await newOrder(2);
    const res = await m.fulfilOrder(order.id, { paymentIntentId: "pi_mock_a", sessionId: session.sessionId });
    expect(res.status).toBe("confirmed");
    const r = await row(order.id);
    expect(r!.acrium_order_id).toBeTruthy();
    expect(r!.paid_at).toBeTruthy();
    expect(m.fakeAcriumControls().getState().quantities[SKU]).toBe(2);
  });

  it("replaying the same webhook twice creates one Acrium order", async () => {
    const { order, session, quote } = await newOrder(1);
    const payload = m.buildMockCompletedEvent({ id: session.sessionId, orderId: order.id, totalCents: quote.totalCents });
    const send = () =>
      m.webhook(new Request("http://x/api/stripe/webhook", { method: "POST", body: payload, headers: { "stripe-signature": m.signMockPayload(payload) } }));
    expect((await send()).status).toBe(200);
    expect((await send()).status).toBe(200);
    expect(m.fakeAcriumControls().getState().orders.filter((o) => o.idempotencyKey === `${order.id}:1`)).toHaveLength(1);
    expect((await row(order.id))!.status).toBe("confirmed");
    const bad = await m.webhook(new Request("http://x/api/stripe/webhook", { method: "POST", body: payload + " ", headers: { "stripe-signature": m.signMockPayload(payload) } }));
    expect(bad.status).toBe(400);
  });

  it("out of stock after payment refunds", async () => {
    const { order, session } = await newOrder(2);
    m.fakeAcriumControls().setQuantity(SKU, 0);
    const res = await m.fulfilOrder(order.id, { paymentIntentId: "pi_mock_b", sessionId: session.sessionId });
    expect(res.status).toBe("refunded");
    const r = await row(order.id);
    expect(r!.stripe_refund_id).toMatch(/^re_mock_/);
    expect(r!.out_of_stock).toEqual([{ sku: SKU, requested: 2, available: 0 }]);
    expect(r!.acrium_key_attempt).toBe(2);
    expect(r!.attention_kind).toBeNull();
    expect(m.mockRefunds()).toHaveLength(1);
  });

  it("a transient Acrium failure stays pending, then the retry confirms", async () => {
    const { order, session } = await newOrder(1);
    m.fakeAcriumControls().failNextCreateOrder("network");
    const res = await m.fulfilOrder(order.id, { paymentIntentId: "pi_mock_c", sessionId: session.sessionId });
    expect(res.status).toBe("pending_fulfilment");
    const r = await row(order.id);
    expect(r!.needs_attention).toBe(true);
    expect(r!.fulfilment_attempts).toBe(1);
    expect(r!.attention_kind).toBe("acrium_retry");
    expect(r!.acrium_key_attempt).toBe(1);
    expect(m.fakeAcriumControls().getState().orders).toHaveLength(0);
    expect(r!.next_attempt_at).toBeTruthy();
    const retry = await m.retryPendingFulfilment(new Date(Date.now() + 3 * 3600_000));
    expect(retry.attempted).toBeGreaterThanOrEqual(1);
    const after = await row(order.id);
    expect(after!.status).toBe("confirmed");
    expect(after!.needs_attention).toBe(false);
  });

  it("rejects a mismatched session id", async () => {
    const { order } = await newOrder(1);
    await expect(m.fulfilOrder(order.id, { paymentIntentId: "pi", sessionId: "cs_other" })).rejects.toThrow(/mismatch/);
  });

  it("uses the key '<order id>:<attempt>'", async () => {
    const { order, session } = await newOrder(1);
    await m.fulfilOrder(order.id, { paymentIntentId: "pi_k", sessionId: session.sessionId });
    expect(m.fakeAcriumControls().getState().orders[0]!.idempotencyKey).toBe(`${order.id}:1`);
  });

  it("write_not_allowed is a config problem, reported by retry and degrading health", async () => {
    const { order, session } = await newOrder(1);
    m.fakeAcriumControls().failNextCreateOrder("write_not_allowed");
    const res = await m.fulfilOrder(order.id, { paymentIntentId: "pi_w", sessionId: session.sessionId });
    expect(res.status).toBe("pending_fulfilment");
    const r = await row(order.id);
    expect(r).toMatchObject({ attention_kind: "config", attention_reason: "Acrium API key lacks Allow writes", needs_attention: true });
    const { GET } = await import("@/app/api/health/route");
    const health = await (await GET()).json();
    expect(health.status).toBe("degraded");
    expect(health.acrium).toMatchObject({ writeBlocked: true });
    expect(health.acrium.ordersAwaitingConfig).toBeGreaterThanOrEqual(1);
    await m.retryPendingFulfilment(new Date(Date.now() + 3 * 3600_000));
    expect((await row(order.id))!.status).toBe("confirmed");
  });

  it("idempotency_key_reused bumps the attempt, flags 'other' and is not auto-retried", async () => {
    const { order, session } = await newOrder(1);
    const { AcriumError, getAcrium } = await import("@/lib/acrium");
    const err = Object.assign(new AcriumError("api_error", "conflict", 409), { detail: "idempotency_key_reused" });
    const spy = vi.spyOn(getAcrium(), "createOrder").mockRejectedValueOnce(err);
    await m.fulfilOrder(order.id, { paymentIntentId: "pi_r", sessionId: session.sessionId });
    spy.mockRestore();
    const r = await row(order.id);
    expect(r).toMatchObject({ status: "pending_fulfilment", attention_kind: "other", acrium_key_attempt: 2, needs_attention: true });
    const retry = await m.retryPendingFulfilment(new Date(Date.now() + 3 * 3600_000));
    expect(retry.results.find((x) => x.orderId === order.id)).toBeUndefined();
  });

  it("unknown_sku refunds like a stock failure", async () => {
    const { order, session } = await newOrder(2);
    const { AcriumError, getAcrium } = await import("@/lib/acrium");
    const err = Object.assign(new AcriumError("api_error", "not found", 404), { detail: `unknown_sku: ${SKU}` });
    const spy = vi.spyOn(getAcrium(), "createOrder").mockRejectedValueOnce(err);
    const res = await m.fulfilOrder(order.id, { paymentIntentId: "pi_u", sessionId: session.sessionId });
    spy.mockRestore();
    expect(res.status).toBe("refunded");
    expect((await row(order.id))!.out_of_stock).toEqual([{ sku: SKU, requested: 2, available: 0 }]);
  });

  it("freight-quoted orders confirm with attention_kind freight_quote", async () => {
    const { order, session } = await newOrder(1);
    await m.withService((db) => db.query("update public.orders set freight_quote_required = true where id = $1", [order.id]));
    await m.fulfilOrder(order.id, { paymentIntentId: "pi_f", sessionId: session.sessionId });
    expect(await row(order.id)).toMatchObject({ status: "confirmed", needs_attention: true, attention_kind: "freight_quote" });
  });

  it("refund failure keeps the order pending with attention_kind refund_failed", async () => {
    const { order, session } = await newOrder(1);
    m.fakeAcriumControls().setQuantity(SKU, 0);
    const spy = vi.spyOn(m.getPayments(), "refund").mockRejectedValueOnce(new Error("stripe down"));
    await m.fulfilOrder(order.id, { paymentIntentId: "pi_x", sessionId: session.sessionId });
    spy.mockRestore();
    expect(await row(order.id)).toMatchObject({ status: "pending_fulfilment", attention_kind: "refund_failed" });
  });

  it("a paid event for a cancelled order is refunded and flagged", async () => {
    const { order, session, quote } = await newOrder(1);
    await m.withService((db) => db.query("update public.orders set status = 'cancelled' where id = $1", [order.id]));
    const res = await m.fulfilOrder(order.id, { paymentIntentId: "pi_mock_late", sessionId: session.sessionId, amountTotalCents: quote.totalCents });
    expect(res.status).toBe("refunded");
    const r = await row(order.id);
    expect(r!.needs_attention).toBe(true);
    expect(r!.stripe_refund_id).toBeTruthy();
  });

  it("an amount mismatch is flagged and not sent to Acrium", async () => {
    const { order, session, quote } = await newOrder(1);
    const before = m.fakeAcriumControls().getState().orders.length;
    await m.fulfilOrder(order.id, { paymentIntentId: "pi_mock_mm", sessionId: session.sessionId, amountTotalCents: quote.totalCents - 1 });
    const r = await row(order.id);
    expect(r!.status).toBe("pending_fulfilment");
    expect(r!.needs_attention).toBe(true);
    expect(m.fakeAcriumControls().getState().orders.length).toBe(before);
  });
});
