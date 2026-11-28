import { describe, expect, it, vi } from "vitest";
import { createHttpAcrium } from "@/lib/acrium/http";
import { ACRIUM_COLUMNS, AcriumError, type CreateOrderInput } from "@/lib/acrium/types";

const KEY = "sk_super_secret_key_123";
const row = { sku: "A-1", name: "Part", price: "1,234.50", quantity: "4", images: '["p/1.jpg"]' };

function mock(status: number, body: unknown, headers: Record<string, string> = {}) {
  return vi.fn(async (_url: unknown, _init?: RequestInit) =>
    new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } }),
  );
}
const client = (fetchImpl: ReturnType<typeof mock>, over: Partial<{ apiId: string; apiKey: string }> = {}) =>
  createHttpAcrium({ url: "https://example.test/api/v1/", apiId: "id_1", apiKey: KEY, fetchImpl: fetchImpl as unknown as typeof fetch, ...over });
const sent = (f: ReturnType<typeof mock>, i = 0) => JSON.parse(String(f.mock.calls[i][1]?.body));
const fail = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return e as AcriumError;
  }
  throw new Error("expected rejection");
};

const order: CreateOrderInput = {
  idempotencyKey: "ord-1",
  items: [{ sku: "A-1", quantity: 2, unitPriceCents: 1999 }],
  customer: { name: "Pat", email: "p@x.test", company: null },
  customerOrderNumber: "PO-9",
  note: "n",
  externalRef: "CL-1001",
};

describe("request bodies", () => {
  it("listProducts sends columns without cost, and options only when given", async () => {
    const f = mock(200, [row]);
    const res = await client(f).listProducts();
    const b = sent(f);
    expect(b).toMatchObject({ api_id: "id_1", api_key: KEY, request_type: "grab_products" });
    expect(b.requested_data).toEqual([...ACRIUM_COLUMNS]);
    expect(b.requested_data).not.toContain("cost");
    expect(b).not.toHaveProperty("limit");
    expect(b).not.toHaveProperty("cursor");
    expect(res.items[0]).toMatchObject({ sku: "A-1", priceCents: 123450, quantity: 4, imagePaths: ["p/1.jpg"] });

    await client(f).listProducts({ limit: 9999, cursor: "c1", updatedSince: "2026-01-01T00:00:00Z" });
    expect(sent(f, 1)).toMatchObject({ limit: 500, cursor: "c1", updated_since: "2026-01-01T00:00:00Z" });
  });
  it("single reads send [sku, ...columns]", async () => {
    const f = mock(200, row);
    await client(f).getProduct("A-1");
    expect(sent(f).request_type).toBe("grab_single_product");
    expect(sent(f).requested_data[0]).toBe("A-1");
    expect(sent(f).requested_data).not.toContain("cost");
    const inv = mock(200, [{ sku: "A-1", quantity: 5 }]);
    expect(await client(inv).getInventory("A-1")).toEqual({ sku: "A-1", quantity: 5 });
    expect(sent(inv).request_type).toBe("grab_single_inventory");
  });
  it("write calls use the provisional shapes", async () => {
    const f = mock(200, { order_id: "O1", status: "created", items: [{ sku: "A-1", quantity_after: 3 }] });
    const r = await client(f).createOrder(order);
    expect(r).toEqual({ ok: true, orderId: "O1", status: "created", items: [{ sku: "A-1", quantityAfter: 3 }] });
    expect(sent(f).requested_data).toEqual({
      idempotency_key: "ord-1",
      source: "website",
      items: [{ sku: "A-1", quantity: 2, unit_price: 19.99 }],
      customer: { name: "Pat", email: "p@x.test", company: null },
      customer_order_number: "PO-9",
      note: "n",
      external_ref: "CL-1001",
    });
    const c = mock(200, {});
    await client(c).cancelOrder({ orderId: "O1" });
    expect(sent(c)).toMatchObject({ request_type: "cancel_order", requested_data: { order_id: "O1" } });
    await client(c).cancelOrder({ idempotencyKey: "k" });
    expect(sent(c, 1).requested_data).toEqual({ idempotency_key: "k" });
    const u = mock(200, { url: "https://signed.test/x", expires_at: "2026-12-01T00:00:00Z" });
    expect(await client(u).getImageUrl("p/1.jpg")).toEqual({ url: "https://signed.test/x", expiresAt: "2026-12-01T00:00:00Z" });
    expect(sent(u)).toMatchObject({ request_type: "grab_image_url", requested_data: { path: "p/1.jpg" } });
    const l = mock(200, { lead_id: "L9" });
    expect(await client(l).saveLead({ type: "engineering", name: "n", email: "e", company: null, message: "m", productSku: null, externalRef: "i1" })).toEqual({ leadId: "L9" });
    expect(sent(l).requested_data).toMatchObject({ name: "n", email: "e", source: "website" });
    expect(sent(l).requested_data.notes).toContain("Ref: i1");
    const dup = mock(409, { error: "duplicate_lead", lead_id: 7 });
    expect(await client(dup).saveLead({ type: "engineering", name: "n", email: "e", company: null, message: "m", productSku: null, externalRef: "i1" })).toEqual({ leadId: "7" });
  });
});

describe("error mapping", () => {
  const cases: [number, string][] = [
    [400, "bad_request"],
    [401, "unauthorized"],
    [403, "write_not_allowed"],
    [500, "unknown"],
  ];
  for (const [status, code] of cases) {
    it(`HTTP ${status} -> ${code}`, async () => {
      const e = await fail(client(mock(status, { error: "nope" })).createOrder(order));
      expect(e).toBeInstanceOf(AcriumError);
      expect(e.code).toBe(code);
      expect(e.status).toBe(status);
    });
  }
  it("5xx is retryable", async () => {
    expect((await fail(client(mock(503, {})).listProducts())).retryable).toBe(true);
  });
  it("429 reads Retry-After", async () => {
    const e = await fail(client(mock(429, { error: "slow" }, { "retry-after": "42" })).listProducts());
    expect(e.code).toBe("rate_limited");
    expect(e.retryAfterSeconds).toBe(42);
  });
  it("200 with error body -> api_error", async () => {
    const e = await fail(client(mock(200, { error: "bad column" })).listProducts());
    expect(e.code).toBe("api_error");
    expect(e.message).toContain("bad column");
  });
  it("409 insufficient_stock is a result", async () => {
    const f = mock(409, { error: "insufficient_stock", items: [{ sku: "A-1", requested: 5, available: 2 }] });
    expect(await client(f).createOrder(order)).toEqual({ ok: false, reason: "insufficient_stock", items: [{ sku: "A-1", requested: 5, available: 2 }] });
  });
  it("documented 404/409 details surface as api_error with detail", async () => {
    const a = await fail(client(mock(404, { error: "unknown_sku", sku: "Z" })).createOrder(order));
    expect(a).toMatchObject({ code: "api_error", detail: "unknown_sku", status: 404 });
    const b = await fail(client(mock(409, { error: "idempotency_key_reused" })).createOrder(order));
    expect(b).toMatchObject({ code: "api_error", detail: "idempotency_key_reused" });
    const c = await fail(client(mock(409, { error: "order_not_pending" })).cancelOrder({ orderId: "O1" }));
    expect(c).toMatchObject({ code: "api_error", detail: "order_not_pending" });
    const d = await fail(client(mock(404, { error: "order_not_found" })).cancelOrder({ orderId: "O1" }));
    expect(d).toMatchObject({ detail: "order_not_found" });
    const e = await fail(client(mock(404, { error: "image_not_found" })).getImageUrl("x"));
    expect(e).toMatchObject({ detail: "image_not_found" });
    const f = await fail(client(mock(400, { error: "invalid_request", message: "bad" })).createOrder(order));
    expect(f).toMatchObject({ code: "bad_request", detail: "invalid_request" });
  });
  it("429 reads retry_after from the body when the header is missing", async () => {
    const e = await fail(client(mock(429, { error: "rate_limited", retry_after: 12 })).listProducts());
    expect(e.retryAfterSeconds).toBe(12);
  });
  it("paged response with next_cursor null is the last page", async () => {
    const r = await client(mock(200, { items: [row], next_cursor: null })).listProducts({ limit: 1 });
    expect(r.nextCursor).toBeNull();
    expect(r.items).toHaveLength(1);
  });
  it("network failure and timeout -> network", async () => {
    const f = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    expect((await fail(client(f as never).listProducts())).code).toBe("network");
    const t = vi.fn(async () => {
      throw new DOMException("timed out", "TimeoutError");
    });
    expect((await fail(client(t as never).listProducts())).code).toBe("network");
  });
  it("not_configured on first call, not at construction", async () => {
    const f = mock(200, []);
    const c = client(f, { apiKey: "" });
    expect((await fail(c.listProducts())).code).toBe("not_configured");
    expect(f).not.toHaveBeenCalled();
  });
  it("never leaks the api key in error messages", async () => {
    const e1 = await fail(client(mock(400, { error: `bad key ${KEY}` })).listProducts());
    expect(e1.message).not.toContain(KEY);
    const f = vi.fn(async () => {
      throw new Error(`connect failed for ${KEY}`);
    });
    const e2 = await fail(client(f as never).listProducts());
    expect(e2.message).not.toContain(KEY);
  });
});

describe("envelopes", () => {
  for (const key of ["data", "products", "items", "result"]) {
    it(`rows under ${key}`, async () => {
      const r = await client(mock(200, { [key]: [row], next_cursor: "n2" })).listProducts();
      expect(r.items).toHaveLength(1);
      expect(r.nextCursor).toBe("n2");
    });
  }
  it("bare array, nextCursor null, skipped rows reported", async () => {
    const r = await client(mock(200, [row, { name: "no sku", price: 1 }])).listProducts();
    expect(r.items).toHaveLength(1);
    expect(r.skipped).toHaveLength(1);
    expect(r.nextCursor).toBeNull();
  });
  it("single product as object or one-element array; missing -> null", async () => {
    expect((await client(mock(200, row)).getProduct("A-1"))?.sku).toBe("A-1");
    expect((await client(mock(200, [row])).getProduct("A-1"))?.sku).toBe("A-1");
    expect((await client(mock(200, { data: row })).getProduct("A-1"))?.sku).toBe("A-1");
    expect(await client(mock(200, [])).getProduct("A-1")).toBeNull();
    expect(await client(mock(200, { error: "SKU not found" })).getProduct("A-1")).toBeNull();
  });
});
