// Raw Acrium row -> typed AcriumProduct. Never throws; unusable rows come back as {ok:false}.
import { parsePriceToCents } from "../money";
import type { AcriumProduct } from "./types";

export type NormalizeResult = { ok: true; product: AcriumProduct } | { ok: false; reason: string };

function str(v: unknown): string | null {
  if (typeof v === "string") return v;
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return null;
}

function trimmedOrNull(v: unknown): string | null {
  const s = str(v)?.trim();
  return s ? s : null;
}

/** Whole number from a number or numeric string; null when not parseable. */
function toInt(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? Math.trunc(v) : null;
  if (typeof v === "string") {
    const cleaned = v.replace(/,/g, "").trim();
    if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
    return Math.trunc(parseFloat(cleaned));
  }
  return null;
}

function parseImages(v: unknown): string[] {
  let value: unknown = v;
  if (typeof v === "string") {
    try {
      value = JSON.parse(v);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(value)) return [];
  return value.filter((x): x is string => typeof x === "string" && x.length > 0);
}

function parseLocation(v: unknown): unknown {
  if (v == null) return null;
  if (typeof v === "string") {
    if (v.trim() === "") return null;
    try {
      return JSON.parse(v);
    } catch {
      return v;
    }
  }
  return v;
}

export function normalizeProductRow(raw: unknown): NormalizeResult {
  try {
    if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, reason: "row is not an object" };
    const r = raw as Record<string, unknown>;

    const sku = trimmedOrNull(r.sku);
    if (!sku) return { ok: false, reason: "missing sku" };

    const priceCents = parsePriceToCents(r.price);
    if (priceCents === null) return { ok: false, reason: `unparseable price for ${sku}` };

    const qty = toInt(r.quantity);
    const lowStock = toInt(r.low_stock_threshold);

    return {
      ok: true,
      product: {
        skuId: trimmedOrNull(r.sku_id),
        sku,
        name: trimmedOrNull(r.name) ?? sku,
        description: trimmedOrNull(r.description),
        quantity: qty === null || qty < 0 ? 0 : qty,
        unit: trimmedOrNull(r.unit),
        priceCents,
        category: trimmedOrNull(r.category),
        lowStockThreshold: lowStock,
        location: parseLocation(r.location),
        createdAt: trimmedOrNull(r.created_at),
        updatedAt: trimmedOrNull(r.updated_at),
        imagePaths: parseImages(r.images),
      },
    };
  } catch (e) {
    return { ok: false, reason: `unexpected error: ${e instanceof Error ? e.message : "unknown"}` };
  }
}
