// Row -> domain mappers shared by every team. Column names match the migrations.
import type { DiscountRule, FreightRule, Order, OrderItem, Product, TaxRate } from "../types";

const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v));
const isoOrNull = (v: unknown): string | null => (v == null ? null : iso(v));

export const PRODUCT_COLUMNS =
  "sku, name, description, price_cents, currency, quantity, unit, category, kind, slug, image_urls, image_thumb_urls, photo_override_url, photo_override_thumb_url, low_stock_threshold, synced_at";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

export function mapProduct(r: Row): Product {
  return {
    sku: r.sku,
    name: r.name,
    description: r.description ?? null,
    priceCents: Number(r.price_cents),
    currency: "USD",
    quantity: Number(r.quantity),
    unit: r.unit ?? null,
    category: r.category ?? null,
    kind: r.kind,
    slug: r.slug,
    imageUrls: r.image_urls ?? [],
    imageThumbUrls: r.image_thumb_urls ?? [],
    photoOverrideUrl: r.photo_override_url ?? null,
    photoOverrideThumbUrl: r.photo_override_thumb_url ?? null,
    lowStockThreshold: r.low_stock_threshold == null ? null : Number(r.low_stock_threshold),
    syncedAt: iso(r.synced_at),
  };
}

export function mapDiscountRule(r: Row): DiscountRule {
  return {
    id: r.rule_id ?? r.id,
    groupId: r.group_id,
    targetCategory: r.target_category ?? null,
    type: r.type,
    value: Number(r.value),
  };
}

export function mapTaxRate(r: Row): TaxRate {
  return { id: r.id, region: r.region ?? null, label: r.label ?? null, rateBps: Number(r.rate_bps) };
}

export function mapFreightRule(r: Row): FreightRule {
  return { id: r.id, category: r.category ?? null, type: r.type, amountCents: Number(r.amount_cents) };
}

export function mapOrderItem(r: Row): OrderItem {
  return {
    id: r.id,
    sku: r.sku,
    name: r.name,
    category: r.category ?? null,
    aliasSku: r.alias_sku ?? null,
    aliasName: r.alias_name ?? null,
    quantity: Number(r.quantity),
    listUnitCents: Number(r.list_unit_cents),
    discountUnitCents: Number(r.discount_unit_cents),
    unitCents: Number(r.unit_cents),
    lineCents: Number(r.line_cents),
    freightType: r.freight_type ?? null,
  };
}

export function mapOrder(r: Row, items: Row[] = []): Order {
  return {
    id: r.id,
    number: Number(r.number),
    workspaceId: r.workspace_id ?? null,
    buyerId: r.buyer_id,
    buyerEmail: r.buyer_email,
    status: r.status,
    listSubtotalCents: Number(r.list_subtotal_cents),
    discountCents: Number(r.discount_cents),
    partsCents: Number(r.parts_cents),
    freightCents: Number(r.freight_cents),
    freightQuoteRequired: !!r.freight_quote_required,
    taxRegion: r.tax_region ?? null,
    taxRateBps: Number(r.tax_rate_bps),
    taxCents: Number(r.tax_cents),
    totalCents: Number(r.total_cents),
    customerOrderNumber: r.customer_order_number ?? null,
    customerNote: r.customer_note ?? null,
    acriumOrderId: r.acrium_order_id ?? null,
    outOfStock: r.out_of_stock ?? null,
    needsAttention: !!r.needs_attention,
    attentionReason: r.attention_reason ?? null,
    createdAt: iso(r.created_at),
    paidAt: isoOrNull(r.paid_at),
    items: items.map(mapOrderItem),
  };
}

/** Human order reference: 1001 -> "CL-1001" */
export function orderRef(number: number): string {
  return `CL-${number}`;
}
