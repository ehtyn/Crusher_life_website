// In-memory Acrium for development and tests. State lives on globalThis so every Next.js
// bundle (route handlers, server actions, scripts) sees the same stock.
import { mediaSlugForProduct } from "../catalog";
import type { FakeAcriumControls, FakeAcriumState, FakeOrder } from "./fake-controls";
import { normalizeProductRow } from "./normalize";
import { AcriumDetailError } from "./errors";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from "./request-shapes";
import { SEED_INVENTORY } from "./seed-inventory";
import {
  AcriumError,
  type AcriumClient,
  type AcriumErrorCode,
  type AcriumProduct,
  type CreateOrderInput,
  type CreateOrderResult,
} from "./types";

interface Internal extends FakeAcriumState {
  products: AcriumProduct[]; // seed order
  updatedAt: Record<string, string>;
  results: Record<string, CreateOrderResult>; // FIRST result per idempotency key, 409 included
  nextOrder: number;
  nextLead: number;
  failNext: AcriumErrorCode | null;
  imageBytes: Record<string, Uint8Array>; // test-only photo bytes by Acrium image path
}

declare global {
  var __clFakeAcrium: Internal | undefined;
}

function freshState(): Internal {
  const products: AcriumProduct[] = [];
  for (const raw of structuredClone(SEED_INVENTORY)) {
    const n = normalizeProductRow(raw);
    if (n.ok) products.push(n.product);
  }
  return {
    products,
    quantities: Object.fromEntries(products.map((p) => [p.sku, p.quantity])),
    updatedAt: Object.fromEntries(products.map((p) => [p.sku, p.updatedAt ?? new Date(0).toISOString()])),
    orders: [],
    leads: [],
    calls: [],
    results: {},
    nextOrder: 1,
    nextLead: 1,
    failNext: null,
    imageBytes: {},
  };
}

function state(): Internal {
  return (globalThis.__clFakeAcrium ??= freshState());
}

function touch(s: Internal, sku: string): void {
  s.updatedAt[sku] = new Date().toISOString();
}

function view(s: Internal, p: AcriumProduct): AcriumProduct {
  return { ...structuredClone(p), quantity: s.quantities[p.sku] ?? 0, updatedAt: s.updatedAt[p.sku] ?? p.updatedAt };
}

function record(s: Internal, requestType: string): void {
  s.calls.push({ requestType, at: new Date().toISOString() });
}

function encodeCursor(offset: number): string {
  return Buffer.from(`o:${offset}`).toString("base64url");
}

function decodeCursor(cursor: string): number {
  const m = /^o:(\d+)$/.exec(Buffer.from(cursor, "base64url").toString());
  if (!m) throw new AcriumError("bad_request", "Invalid cursor", 400);
  return Number(m[1]);
}

function restoreStock(s: Internal, order: FakeOrder): void {
  for (const i of order.input.items) {
    s.quantities[i.sku] = (s.quantities[i.sku] ?? 0) + i.quantity;
    touch(s, i.sku);
  }
}

export function createFakeAcrium(): AcriumClient {
  return {
    mode: "fake",

    async listProducts(opts = {}) {
      const s = state();
      record(s, "grab_products");
      const limit = Math.max(1, Math.min(MAX_PAGE_SIZE, Math.trunc(opts.limit ?? DEFAULT_PAGE_SIZE)));
      const offset = opts.cursor ? decodeCursor(opts.cursor) : 0;
      const since = opts.updatedSince ? Date.parse(opts.updatedSince) : NaN;
      const all = Number.isFinite(since) ? s.products.filter((p) => Date.parse(s.updatedAt[p.sku] ?? "") > since) : s.products;
      const page = all.slice(offset, offset + limit);
      return {
        items: page.map((p) => view(s, p)),
        nextCursor: offset + limit < all.length ? encodeCursor(offset + limit) : null,
        skipped: [],
      };
    },

    async getProduct(sku) {
      const s = state();
      record(s, "grab_single_product");
      const p = s.products.find((x) => x.sku === sku);
      return p ? view(s, p) : null;
    },

    async getInventory(sku) {
      const s = state();
      record(s, "grab_single_inventory");
      return sku in s.quantities ? { sku, quantity: s.quantities[sku] } : null;
    },

    async createOrder(input: CreateOrderInput) {
      const s = state();
      record(s, "create_order");
      if (s.failNext) {
        const code = s.failNext;
        s.failNext = null;
        throw new AcriumError(code, `Fake Acrium: forced ${code}`, null, code === "rate_limited" ? 30 : null);
      }
      const existing = s.results[input.idempotencyKey];
      if (existing) return structuredClone(existing);
      if (!input.items.length) throw new AcriumDetailError("items required", "invalid_request", 400, "bad_request");

      const wanted = new Map<string, number>();
      for (const i of input.items) {
        if (!Number.isInteger(i.quantity) || i.quantity <= 0) throw new AcriumDetailError(`Invalid quantity for ${i.sku}`, "invalid_request", 400, "bad_request");
        if (!(i.sku in s.quantities)) throw new AcriumDetailError(`Unknown SKU ${i.sku}`, "unknown_sku", 404);
        wanted.set(i.sku, (wanted.get(i.sku) ?? 0) + i.quantity);
      }
      const short = [...wanted]
        .map(([sku, requested]) => ({ sku, requested, available: s.quantities[sku] ?? 0 }))
        .filter((i) => i.requested > i.available);
      if (short.length) {
        const res: CreateOrderResult = { ok: false, reason: "insufficient_stock", items: short };
        s.results[input.idempotencyKey] = res; // Acrium stores the first answer, 409 included
        return structuredClone(res);
      }

      for (const [sku, qty] of wanted) {
        s.quantities[sku] -= qty;
        touch(s, sku);
      }
      const orderId = `FAKE-${s.nextOrder++}`;
      s.orders.push({ orderId, idempotencyKey: input.idempotencyKey, input: structuredClone(input), status: "created", createdAt: new Date().toISOString() });
      const result: Extract<CreateOrderResult, { ok: true }> = {
        ok: true,
        orderId,
        status: "pending",
        items: [...wanted.keys()].map((sku) => ({ sku, quantityAfter: s.quantities[sku] })),
      };
      s.results[input.idempotencyKey] = result;
      return structuredClone(result);
    },

    async cancelOrder(input) {
      const s = state();
      record(s, "cancel_order");
      const order = s.orders.find((o) => ("orderId" in input ? o.orderId === input.orderId : o.idempotencyKey === input.idempotencyKey));
      if (!order) throw new AcriumDetailError("Order not found", "order_not_found", 404);
      if (order.status === "created") {
        order.status = "cancelled";
        restoreStock(s, order);
      }
      return { ok: true };
    },

    async getImageUrl(path) {
      const s = state();
      record(s, "grab_image_url");
      const bytes = s.imageBytes[path];
      if (bytes) return { url: `data:application/octet-stream;base64,${Buffer.from(bytes).toString("base64")}`, expiresAt: null };
      const owner = s.products.find((p) => p.imagePaths.includes(path));
      const slug = owner ? mediaSlugForProduct(owner.category, owner.name) : null;
      // The fake serves the art team's model renders; parts without one have no photo.
      if (!slug) throw new AcriumDetailError("image_not_found", "image_not_found", 404);
      return { url: `/media/models/${slug}.webp`, expiresAt: null };
    },

    async saveLead(input) {
      const s = state();
      record(s, "save_lead");
      const leadId = `FAKE-LEAD-${s.nextLead++}`;
      s.leads.push({ ...structuredClone(input), leadId });
      return { leadId };
    },
  };
}

export function fakeAcriumControls(): FakeAcriumControls {
  return {
    setImagePaths(sku, paths) {
      const s = state();
      const p = s.products.find((x) => x.sku === sku);
      if (!p) throw new Error(`Unknown fake SKU ${sku}`);
      p.imagePaths = [...paths];
      touch(s, sku);
    },
    setImageBytes(path, bytes) {
      const s = state();
      if (bytes) s.imageBytes[path] = bytes;
      else delete s.imageBytes[path];
    },
    setQuantity(sku, quantity) {
      const s = state();
      if (!(sku in s.quantities)) throw new Error(`Unknown fake SKU ${sku}`);
      s.quantities[sku] = Math.max(0, Math.trunc(quantity));
      touch(s, sku);
    },
    failNextCreateOrder(code) {
      state().failNext = code;
    },
    reset() {
      globalThis.__clFakeAcrium = freshState();
    },
    getState() {
      const s = state();
      return structuredClone({ quantities: s.quantities, orders: s.orders, leads: s.leads, calls: s.calls });
    },
  };
}
