import { describe, expect, it } from "vitest";
import { cleanOptional, parseQuantity, parseRegion, parseSku, safeNextPath } from "@/lib/storefront/cart-input";
import { imageSourcesFor } from "@/lib/storefront/media";
import { filterAndRank, viewFor, type StorefrontProduct } from "@/lib/storefront/queries";
import { relativeTime } from "@/components/relative-time";
import type { Product } from "@/lib/types";

const product = (over: Partial<Product>): Product => ({
  sku: "CL-X",
  name: "Thing",
  description: null,
  priceCents: 10000,
  currency: "USD",
  quantity: 5,
  unit: "each",
  category: "Part: Liners",
  kind: "part",
  slug: "cl-x",
  imageUrls: [],
  imageThumbUrls: [],
  photoOverrideUrl: null,
  photoOverrideThumbUrl: null,
  lowStockThreshold: null,
  syncedAt: "2026-11-28T00:00:00Z",
  ...over,
});

describe("cart input", () => {
  it("parses quantities 1..9999", () => {
    expect(parseQuantity("3")).toBe(3);
    expect(parseQuantity(" 9999 ")).toBe(9999);
    expect(parseQuantity("10000")).toBeNull();
    expect(parseQuantity("0")).toBeNull();
    expect(parseQuantity("0", { allowZero: true })).toBe(0);
    expect(parseQuantity("-1")).toBeNull();
    expect(parseQuantity("1.5")).toBeNull();
    expect(parseQuantity("abc")).toBeNull();
    expect(parseQuantity(null)).toBeNull();
  });
  it("parses sku, region and text", () => {
    expect(parseSku(" CL-1 ")).toBe("CL-1");
    expect(parseSku("")).toBeNull();
    expect(parseSku("x".repeat(81))).toBeNull();
    expect(parseRegion("US-TX")).toBe("US-TX");
    expect(parseRegion("XX")).toBeNull();
    expect(cleanOptional("  PO\n77 ", 64)).toBe("PO 77");
    expect(cleanOptional("   ", 64)).toBeNull();
    expect(cleanOptional("abcdef", 3)).toBe("abc");
  });
  it("only honours same-site next paths", () => {
    expect(safeNextPath("/cart")).toBe("/cart");
    expect(safeNextPath("/order/1?x=1")).toBe("/order/1?x=1");
    expect(safeNextPath("//evil.com")).toBe("/");
    expect(safeNextPath("/\\evil.com")).toBe("/");
    expect(safeNextPath("https://evil.com")).toBe("/");
    expect(safeNextPath("cart", "/account")).toBe("/account");
    expect(safeNextPath(undefined)).toBe("/");
  });
});

describe("image sources", () => {
  it("orders override, first photo, model render", () => {
    expect(imageSourcesFor(product({ photoOverrideUrl: "/o.jpg", imageUrls: ["/a.jpg", "/b.jpg"], name: "Mantle" }))).toEqual([
      "/o.jpg",
      "/a.jpg",
      "/media/models/liner-set.webp",
    ]);
  });
  it("cards use thumbnails, product pages the detail image, old rows fall back to what they have", () => {
    const p = product({ photoOverrideUrl: "/o.webp", photoOverrideThumbUrl: "/o-t.webp", imageUrls: ["/a.webp"], imageThumbUrls: ["/a-t.webp"], name: "Mantle" });
    expect(imageSourcesFor(p, undefined, "thumb")).toEqual(["/o-t.webp", "/a-t.webp", "/media/models/liner-set.webp"]);
    expect(imageSourcesFor(p)).toEqual(["/o.webp", "/a.webp", "/media/models/liner-set.webp"]);
    const old = product({ imageUrls: ["/a.jpg"], name: "Mantle" });
    expect(imageSourcesFor(old, undefined, "thumb")).toEqual(["/a.jpg", "/media/models/liner-set.webp"]);
  });
  it("falls back to nothing for unknown categories", () => {
    expect(imageSourcesFor(product({ category: "Part: Hydraulics", name: "Filter kit" }))).toEqual([]);
  });
});

describe("viewer pricing and search", () => {
  const aliases = new Map([["CL-MTL", { aliasSku: "GRQ-44817", aliasName: "Plant 2 cone mantle" }]]);
  const rules = [{ id: "r1", groupId: "g", targetCategory: "Part: Liners", type: "percent" as const, value: 1000 }];
  const items: StorefrontProduct[] = [
    viewFor(product({ sku: "CL-BLT", name: "Conveyor belt", category: "Part: Conveyor Belts" }), aliases, rules),
    viewFor(product({ sku: "CL-MTL", name: "Mantle, 300-class cone" }), aliases, rules),
  ];
  it("resolves alias and discounted price", () => {
    expect(items[1].aliasSku).toBe("GRQ-44817");
    expect(items[1].yourUnitCents).toBe(9000);
    expect(items[0].yourUnitCents).toBeNull();
    expect(items[0].aliasSku).toBeNull();
  });
  it("matches alias sku and alias name", () => {
    expect(filterAndRank(items, "GRQ-44817").map((i) => i.sku)).toEqual(["CL-MTL"]);
    expect(filterAndRank(items, "plant 2").map((i) => i.sku)).toEqual(["CL-MTL"]);
    expect(filterAndRank(items, "").length).toBe(2);
    expect(filterAndRank(items, "nothing-like-this")).toEqual([]);
  });
});

describe("relativeTime", () => {
  const now = Date.parse("2026-11-28T12:00:00Z");
  it("formats", () => {
    expect(relativeTime("2026-11-28T11:59:50Z", now)).toBe("just now");
    expect(relativeTime("2026-11-28T11:56:00Z", now)).toBe("4 minutes ago");
    expect(relativeTime("2026-11-28T10:00:00Z", now)).toBe("2 hours ago");
    expect(relativeTime("2026-11-26T12:00:00Z", now)).toBe("2 days ago");
  });
});
