// Cart cookie format (pure; unit-tested). Cookie "cl_cart" = JSON CartState, capped in size.
import { isRegionCode } from "./catalog";
import type { CartState } from "./types";

export const CART_COOKIE = "cl_cart";
export const MAX_CART_LINES = 50;
export const MAX_LINE_QTY = 9999;

export function emptyCart(): CartState {
  return { lines: [], customerOrderNumber: null, customerNote: null, region: null };
}

function cleanText(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
  return s.length ? s : null;
}

/** Parse untrusted cookie text into a valid CartState. Never throws. */
export function parseCart(raw: string | undefined | null): CartState {
  if (!raw) return emptyCart();
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return emptyCart();
  }
  if (!data || typeof data !== "object") return emptyCart();
  const d = data as Record<string, unknown>;
  const merged = new Map<string, number>();
  if (Array.isArray(d.lines)) {
    for (const l of d.lines.slice(0, MAX_CART_LINES)) {
      if (!l || typeof l !== "object") continue;
      const sku = cleanText((l as Record<string, unknown>).sku, 80);
      const qty = Number((l as Record<string, unknown>).quantity);
      if (!sku || !Number.isInteger(qty) || qty <= 0) continue;
      merged.set(sku, Math.min(MAX_LINE_QTY, (merged.get(sku) ?? 0) + qty));
    }
  }
  const region = typeof d.region === "string" && isRegionCode(d.region) ? d.region : null;
  return {
    lines: [...merged].map(([sku, quantity]) => ({ sku, quantity })),
    customerOrderNumber: cleanText(d.customerOrderNumber, 64),
    customerNote: cleanText(d.customerNote, 500),
    region,
  };
}

export function serializeCart(cart: CartState): string {
  return JSON.stringify(cart);
}

export function setLineQuantity(cart: CartState, sku: string, quantity: number): CartState {
  const q = Math.min(MAX_LINE_QTY, Math.max(0, Math.floor(quantity)));
  const others = cart.lines.filter((l) => l.sku !== sku);
  const existingIdx = cart.lines.findIndex((l) => l.sku === sku);
  if (q === 0) return { ...cart, lines: others };
  if (existingIdx === -1) {
    if (cart.lines.length >= MAX_CART_LINES) return cart;
    return { ...cart, lines: [...cart.lines, { sku, quantity: q }] };
  }
  return { ...cart, lines: cart.lines.map((l) => (l.sku === sku ? { sku, quantity: q } : l)) };
}

export function addToCart(cart: CartState, sku: string, quantity: number): CartState {
  const current = cart.lines.find((l) => l.sku === sku)?.quantity ?? 0;
  return setLineQuantity(cart, sku, current + quantity);
}

export function cartCount(cart: CartState): number {
  return cart.lines.reduce((s, l) => s + l.quantity, 0);
}
