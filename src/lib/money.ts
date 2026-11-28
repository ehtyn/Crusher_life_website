import type { BasisPoints, Cents } from "./types";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/** 123456 -> "$1,234.56" */
export function formatCents(cents: Cents): string {
  return usd.format(cents / 100);
}

/** 825 -> "8.25%" */
export function formatBps(bps: BasisPoints): string {
  return `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 2)}%`;
}

/**
 * Parse a price that may arrive as a number or string ("1,234.50", "$12", "12.3")
 * into integer cents. Returns null when it cannot be parsed or is negative.
 */
export function parsePriceToCents(input: unknown): Cents | null {
  if (typeof input === "number") {
    if (!Number.isFinite(input) || input < 0) return null;
    return Math.round(input * 100);
  }
  if (typeof input === "string") {
    const cleaned = input.replace(/[$,\s]/g, "").replace(/usd$/i, "");
    if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
    return Math.round(parseFloat(cleaned) * 100);
  }
  return null;
}

/** "12.50" (dollars, admin form input) -> 1250. Null when invalid. */
export function dollarsInputToCents(input: string): Cents | null {
  return parsePriceToCents(input.trim());
}

/** "8.25" (percent, admin form input) -> 825 bps. Null when invalid or > 100. */
export function percentInputToBps(input: string): BasisPoints | null {
  const s = input.trim().replace(/%$/, "");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const bps = Math.round(parseFloat(s) * 100);
  return bps > 10000 ? null : bps;
}
