import { beforeEach, describe, expect, it } from "vitest";
import { createFakeAcrium, fakeAcriumControls } from "@/lib/acrium/fake";
import { AcriumError, type CreateOrderInput } from "@/lib/acrium/types";

const fake = createFakeAcrium();
const ctl = fakeAcriumControls();
beforeEach(() => ctl.reset());

const order = (key: string, items: { sku: string; quantity: number }[]): CreateOrderInput => ({
  idempotencyKey: key,
  items: items.map((i) => ({ ...i, unitPriceCents: 100 })),
  customer: { name: null, email: "a@b.test", company: null },
  customerOrderNumber: null,
  note: null,
  externalRef: "CL-1",
});

async function inStock(min: number) {
  const { items } = await fake.listProducts({ limit: 500 });
  return items.filter((p) => p.quantity >= min);
}

describe("fake acrium", () => {
  it("paginates with opaque cursors", async () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const r = await fake.listProducts({ limit: 10, cursor });
      seen.push(...r.items.map((p) => p.sku));
      cursor = r.nextCursor;
      pages++;
    } while (cursor);
    expect(seen).toHaveLength(41);
    expect(new Set(seen).size).toBe(41);
    expect(pages).toBe(5);
    expect((await fake.listProducts()).nextCursor).toBeNull();
    await expect(fake.listProducts({ cursor: "garbage" })).rejects.toBeInstanceOf(AcriumError);
  });
  it("updatedSince returns only changed rows", async () => {
    const [a] = await inStock(0);
    const since = new Date(Date.now() - 1000).toISOString();
    ctl.setQuantity(a.sku, 77);
    const r = await fake.listProducts({ updatedSince: since });
    expect(r.items.map((p) => p.sku)).toEqual([a.sku]);
    expect(r.items[0].quantity).toBe(77);
  });
  it("createOrder is idempotent", async () => {
    const [p] = await inStock(3);
    const before = p.quantity;
    const r1 = await fake.createOrder(order("k1", [{ sku: p.sku, quantity: 2 }]));
    const r2 = await fake.createOrder(order("k1", [{ sku: p.sku, quantity: 2 }]));
    expect(r1).toEqual(r2);
    expect(r1).toMatchObject({ ok: true, orderId: "FAKE-1", status: "pending" });
    expect((await fake.getInventory(p.sku))?.quantity).toBe(before - 2);
    expect(ctl.getState().orders).toHaveLength(1);
  });
  it("insufficient stock leaves everything untouched and lists every short item", async () => {
    const [a, b] = await inStock(1);
    const qa = a.quantity;
    const r = await fake.createOrder(order("k2", [{ sku: a.sku, quantity: 1 }, { sku: b.sku, quantity: b.quantity + 5 }]));
    expect(r).toEqual({ ok: false, reason: "insufficient_stock", items: [{ sku: b.sku, requested: b.quantity + 5, available: b.quantity }] });
    expect((await fake.getInventory(a.sku))?.quantity).toBe(qa);
    expect((await fake.getInventory(b.sku))?.quantity).toBe(b.quantity);
    // first answer (409 included) is stored under the key
    const again = await fake.createOrder(order("k2", [{ sku: a.sku, quantity: 1 }]));
    expect(again).toEqual(r);
    const r2 = await fake.createOrder(order("k3", [{ sku: a.sku, quantity: qa + 1 }, { sku: b.sku, quantity: b.quantity + 1 }]));
    expect(r2.ok === false && r2.items).toHaveLength(2);
  });
  it("cancel restores stock exactly once", async () => {
    const [p] = await inStock(2);
    const before = p.quantity;
    const r = await fake.createOrder(order("k4", [{ sku: p.sku, quantity: 2 }]));
    if (!r.ok) throw new Error("order failed");
    await fake.cancelOrder({ orderId: r.orderId });
    await fake.cancelOrder({ idempotencyKey: "k4" });
    expect((await fake.getInventory(p.sku))?.quantity).toBe(before);
  });
  it("unknown sku is a 404 unknown_sku; cancelling an unknown order is order_not_found", async () => {
    await expect(fake.createOrder(order("k9", [{ sku: "NOPE", quantity: 1 }]))).rejects.toMatchObject({ detail: "unknown_sku" });
    await expect(fake.cancelOrder({ orderId: "FAKE-99" })).rejects.toMatchObject({ detail: "order_not_found" });
  });
  it("failNextCreateOrder throws once", async () => {
    const [p] = await inStock(1);
    ctl.failNextCreateOrder("rate_limited");
    await expect(fake.createOrder(order("k5", [{ sku: p.sku, quantity: 1 }]))).rejects.toMatchObject({ code: "rate_limited" });
    expect((await fake.createOrder(order("k5", [{ sku: p.sku, quantity: 1 }]))).ok).toBe(true);
  });
  it("image urls are site-local, leads get ids, calls are recorded", async () => {
    const { items } = await fake.listProducts({ limit: 5 });
    const { url } = await fake.getImageUrl(items[0].imagePaths[0]);
    expect(url).toMatch(/^\/media\/models\/[a-z-]+\.webp$/);
    await expect(fake.getImageUrl("nope/none.jpg")).rejects.toMatchObject({ detail: "image_not_found" });
    const lead = { type: "engineering" as const, name: "n", email: "e@x.test", company: null, message: "m", productSku: null, externalRef: "i" };
    expect((await fake.saveLead(lead)).leadId).toBe("FAKE-LEAD-1");
    expect((await fake.saveLead(lead)).leadId).toBe("FAKE-LEAD-2");
    expect(ctl.getState().calls.map((c) => c.requestType)).toContain("save_lead");
  });
  it("state is shared via globalThis", () => {
    ctl.setQuantity((ctl.getState().orders, Object.keys(ctl.getState().quantities)[0]), 5);
    expect(Object.values(fakeAcriumControls().getState().quantities)).toContain(5);
  });
});
