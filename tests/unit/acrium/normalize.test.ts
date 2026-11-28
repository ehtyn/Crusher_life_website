import { describe, expect, it } from "vitest";
import { normalizeProductRow } from "@/lib/acrium/normalize";
import { SEED_INVENTORY } from "@/lib/acrium/seed-inventory";

const base = { sku: " CL-X ", name: "Thing", price: 12.5, quantity: 3 };
const ok = (raw: unknown) => {
  const r = normalizeProductRow(raw);
  if (!r.ok) throw new Error(r.reason);
  return r.product;
};

describe("normalizeProductRow", () => {
  it("handles numeric and string prices", () => {
    expect(ok(base).priceCents).toBe(1250);
    expect(ok({ ...base, price: "3,620.00" }).priceCents).toBe(362000);
    expect(ok({ ...base, price: "$42.50" }).priceCents).toBe(4250);
  });
  it("skips unparseable prices and missing skus, never throws", () => {
    expect(normalizeProductRow({ ...base, price: "call us" }).ok).toBe(false);
    expect(normalizeProductRow({ ...base, price: null }).ok).toBe(false);
    expect(normalizeProductRow({ ...base, sku: "  " }).ok).toBe(false);
    expect(normalizeProductRow({ name: "x", price: 1 }).ok).toBe(false);
    expect(normalizeProductRow(null).ok).toBe(false);
    expect(normalizeProductRow("str").ok).toBe(false);
  });
  it("trims sku and defaults name to sku", () => {
    const p = ok({ sku: " A-1 ", price: 1 });
    expect(p.sku).toBe("A-1");
    expect(p.name).toBe("A-1");
  });
  it("clamps quantity", () => {
    expect(ok({ ...base, quantity: -4 }).quantity).toBe(0);
    expect(ok({ ...base, quantity: "7" }).quantity).toBe(7);
    expect(ok({ ...base, quantity: "abc" }).quantity).toBe(0);
    expect(ok({ ...base, quantity: NaN }).quantity).toBe(0);
    expect(ok({ ...base, quantity: 2.9 }).quantity).toBe(2);
  });
  it("parses images defensively", () => {
    expect(ok({ ...base, images: '["a/b.jpg","c.jpg"]' }).imagePaths).toEqual(["a/b.jpg", "c.jpg"]);
    expect(ok({ ...base, images: "{not json" }).imagePaths).toEqual([]);
    expect(ok({ ...base, images: ["x", 3, null] }).imagePaths).toEqual(["x"]);
    expect(ok({ ...base, images: '"just a string"' }).imagePaths).toEqual([]);
    expect(ok(base).imagePaths).toEqual([]);
  });
  it("parses location defensively", () => {
    expect(ok({ ...base, location: '{"bin":"A-1"}' }).location).toEqual({ bin: "A-1" });
    expect(ok({ ...base, location: "Shelf 4" }).location).toBe("Shelf 4");
    expect(ok({ ...base, location: "" }).location).toBeNull();
    expect(ok(base).location).toBeNull();
  });
  it("handles low stock threshold and ids", () => {
    expect(ok({ ...base, low_stock_threshold: "5" }).lowStockThreshold).toBe(5);
    expect(ok({ ...base, low_stock_threshold: null }).lowStockThreshold).toBeNull();
    expect(ok({ ...base, sku_id: 12 }).skuId).toBe("12");
  });
  it("normalizes every seed row", () => {
    expect(SEED_INVENTORY).toHaveLength(41);
    for (const raw of SEED_INVENTORY) expect(normalizeProductRow(raw).ok).toBe(true);
  });
});
