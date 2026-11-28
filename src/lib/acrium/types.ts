// Acrium connector contract. Everything outside src/lib/acrium talks to this interface only.
// Live today (read): grab_products, grab_single_product, grab_single_inventory.
// Provisional (write + extras, shapes not final): see ./provisional.ts.

/** Columns we may request. `cost` is deliberately absent: it is never requested. */
export const ACRIUM_COLUMNS = [
  "sku_id",
  "project_id",
  "sku",
  "name",
  "description",
  "quantity",
  "unit",
  "price",
  "category",
  "low_stock_threshold",
  "location",
  "created_at",
  "updated_at",
  "images",
] as const;
export type AcriumColumn = (typeof ACRIUM_COLUMNS)[number];

/**
 * One row as the live API returns it. Types are loose on purpose: `price` may be a
 * number or a string, `images` and `location` are JSON-encoded strings, and any
 * field may be missing or null.
 */
export interface AcriumRawProduct {
  sku_id?: string | number | null;
  project_id?: string | number | null;
  sku?: string | null;
  name?: string | null;
  description?: string | null;
  quantity?: number | string | null;
  unit?: string | null;
  price?: number | string | null;
  category?: string | null;
  low_stock_threshold?: number | string | null;
  location?: string | null; // JSON-encoded
  created_at?: string | null;
  updated_at?: string | null;
  images?: string | null; // JSON-encoded array of private bucket paths
  [extra: string]: unknown;
}

/** A row after normalizeProductRow(): typed, cents, parsed JSON. */
export interface AcriumProduct {
  skuId: string | null;
  sku: string;
  name: string;
  description: string | null;
  quantity: number;
  unit: string | null;
  priceCents: number; // USD cents; Acrium has no currency field
  category: string | null;
  lowStockThreshold: number | null;
  location: unknown; // parsed JSON or null
  createdAt: string | null;
  updatedAt: string | null;
  imagePaths: string[]; // private bucket paths, NOT URLs; use getImageUrl()
}

export interface ListProductsOptions {
  updatedSince?: string; // ISO; provisional (ignored by the live API today)
  limit?: number; // provisional; default 100, max 500
  cursor?: string | null; // provisional
}

export interface ListProductsResult {
  items: AcriumProduct[];
  nextCursor: string | null; // null when no more pages (always null on today's live API)
  skipped: { reason: string; raw: unknown }[]; // rows that failed normalization
}

export interface CreateOrderInput {
  idempotencyKey: string; // our order id
  items: { sku: string; quantity: number; unitPriceCents: number }[];
  customer: { name: string | null; email: string; company: string | null };
  customerOrderNumber: string | null;
  note: string | null;
  externalRef: string; // our human order number, e.g. "CL-1001"
}

export type CreateOrderResult =
  | { ok: true; orderId: string; status: string; items: { sku: string; quantityAfter: number }[] }
  | { ok: false; reason: "insufficient_stock"; items: { sku: string; requested: number; available: number }[] };

export type CancelOrderInput = { orderId: string } | { idempotencyKey: string };

export interface LeadInput {
  type: "machine_sale" | "machine_repair" | "engineering";
  name: string;
  email: string;
  company: string | null;
  message: string;
  productSku: string | null;
  externalRef: string; // our inquiry id
}

/** Error kinds surfaced by every implementation. */
export type AcriumErrorCode =
  | "bad_request" // 400
  | "unauthorized" // 401
  | "write_not_allowed" // 403 on write calls when the key lacks "Allow writes"
  | "rate_limited" // 429
  | "api_error" // HTTP 200 with {"error": ...}
  | "network" // fetch failed / timeout
  | "not_configured" // missing env
  | "unknown";

export class AcriumError extends Error {
  constructor(
    public readonly code: AcriumErrorCode,
    message: string,
    public readonly status: number | null = null,
    public readonly retryAfterSeconds: number | null = null,
  ) {
    super(message);
    this.name = "AcriumError";
  }
  /** Worth retrying later (rate limit, network, 5xx). */
  get retryable(): boolean {
    return this.code === "rate_limited" || this.code === "network" || (this.status !== null && this.status >= 500);
  }
}

export interface AcriumClient {
  readonly mode: "fake" | "http";
  /** Live: grab_products. One page; loop on nextCursor. */
  listProducts(opts?: ListProductsOptions): Promise<ListProductsResult>;
  /** Live: grab_single_product. Null when the SKU does not exist. */
  getProduct(sku: string): Promise<AcriumProduct | null>;
  /** Live: grab_single_inventory. Null when the SKU does not exist. */
  getInventory(sku: string): Promise<{ sku: string; quantity: number } | null>;
  /** Provisional: create_order. Insufficient stock is a result, not a throw; other failures throw AcriumError. */
  createOrder(input: CreateOrderInput): Promise<CreateOrderResult>;
  /** Provisional: cancel_order. Restores stock. Idempotent. */
  cancelOrder(input: CancelOrderInput): Promise<{ ok: true }>;
  /** Provisional: grab_image_url. Signed URL valid >= 15 minutes. */
  getImageUrl(path: string): Promise<{ url: string; expiresAt: string | null }>;
  /** Provisional: save_lead (shape unknown). Returns the Acrium lead id when given one. */
  saveLead(input: LeadInput): Promise<{ leadId: string | null }>;
}
