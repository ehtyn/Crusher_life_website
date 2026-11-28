// Request/response shapes for the Acrium write API and paged reads, per
// https://acriumautomated.com/docs/api. http.ts calls these helpers and nothing else knows
// the shapes, so a change in the API is a one-file edit.
import type { CancelOrderInput, CreateOrderInput, CreateOrderResult, LeadInput, ListProductsOptions } from "./types";

export const REQUEST_TYPES = {
  createOrder: "create_order",
  cancelOrder: "cancel_order",
  imageUrl: "grab_image_url",
  saveLead: "save_lead",
} as const;

export const DEFAULT_PAGE_SIZE = 100;
export const MAX_PAGE_SIZE = 500;

/** Extra top-level body keys for grab_products. Sent only when provided. */
export function listProductsExtras(opts: ListProductsOptions = {}): Record<string, unknown> {
  const extra: Record<string, unknown> = {};
  if (opts.updatedSince) extra.updated_since = opts.updatedSince;
  if (opts.limit !== undefined) extra.limit = Math.max(1, Math.min(MAX_PAGE_SIZE, Math.trunc(opts.limit)));
  if (opts.cursor) extra.cursor = opts.cursor;
  return extra;
}

/** Cursor for the next page, from a grab_products response body; null when absent. */
export function readNextCursor(body: unknown): string | null {
  if (body && typeof body === "object" && !Array.isArray(body)) {
    const c = (body as Record<string, unknown>).next_cursor;
    if (typeof c === "string" && c) return c;
    if (typeof c === "number") return String(c);
  }
  return null;
}

export function buildCreateOrderData(input: CreateOrderInput): Record<string, unknown> {
  return {
    idempotency_key: input.idempotencyKey,
    source: "website",
    items: input.items.map((i) => ({ sku: i.sku, quantity: i.quantity, unit_price: i.unitPriceCents / 100 })),
    customer: { name: input.customer.name, email: input.customer.email, company: input.customer.company },
    customer_order_number: input.customerOrderNumber,
    note: input.note,
    external_ref: input.externalRef,
  };
}

function asObj(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

/** 2xx body of create_order. Returns null when the body does not look like an order. */
export function parseCreateOrderResponse(body: unknown): Extract<CreateOrderResult, { ok: true }> | null {
  const b = asObj(body);
  if (b.order_id === undefined || b.order_id === null) return null;
  const items = Array.isArray(b.items) ? b.items : [];
  return {
    ok: true,
    orderId: String(b.order_id),
    status: typeof b.status === "string" ? b.status : "pending",
    items: items
      .map((i) => asObj(i))
      .filter((i) => typeof i.sku === "string")
      .map((i) => ({ sku: String(i.sku), quantityAfter: Number(i.quantity_after ?? 0) })),
  };
}

/** 409 body of create_order -> insufficient_stock result, or null if it is some other conflict. */
export function parseInsufficientStock(body: unknown): Extract<CreateOrderResult, { ok: false }> | null {
  const b = asObj(body);
  if (b.error !== "insufficient_stock") return null;
  const items = Array.isArray(b.items) ? b.items : [];
  return {
    ok: false,
    reason: "insufficient_stock",
    items: items
      .map((i) => asObj(i))
      .filter((i) => typeof i.sku === "string")
      .map((i) => ({ sku: String(i.sku), requested: Number(i.requested ?? 0), available: Number(i.available ?? 0) })),
  };
}

export function buildCancelOrderData(input: CancelOrderInput): Record<string, unknown> {
  return "orderId" in input ? { order_id: input.orderId } : { idempotency_key: input.idempotencyKey };
}

export function buildImageUrlData(path: string): Record<string, unknown> {
  return { path };
}

export function parseImageUrlResponse(body: unknown): { url: string; expiresAt: string | null } | null {
  const b = asObj(body);
  const inner = typeof b.url === "string" ? b : asObj(b.data ?? b.result);
  if (typeof inner.url !== "string" || !inner.url) return null;
  return { url: inner.url, expiresAt: typeof inner.expires_at === "string" ? inner.expires_at : null };
}

/** Documented save_lead fields: name, phone, email, notes, source, ... (no company/type/product columns). */
export function buildSaveLeadData(input: LeadInput): Record<string, unknown> {
  const notes = [
    `Website inquiry: ${input.type.replace(/_/g, " ")}`,
    input.company ? `Company: ${input.company}` : null,
    input.productSku ? `Product: ${input.productSku}` : null,
    `Ref: ${input.externalRef}`,
    "",
    input.message,
  ]
    .filter((x) => x !== null)
    .join("\n")
    .slice(0, 4000);
  return { name: input.name, email: input.email, notes, source: "website" };
}

export function parseSaveLeadResponse(body: unknown): { leadId: string | null } {
  const b = asObj(body);
  const id = b.lead_id ?? b.id;
  return { leadId: typeof id === "string" || typeof id === "number" ? String(id) : null };
}
