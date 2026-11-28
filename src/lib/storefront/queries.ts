// Storefront reads. Products are public-read under RLS, so every read runs as the viewer.
import "server-only";
import { cache } from "react";
import { loadAliasesForUser, type AliasMap } from "../aliases";
import { q, q1, withUser } from "../db";
import { mapProduct, PRODUCT_COLUMNS } from "../db/mappers";
import { loadPricingContext } from "../checkout/quote";
import { bestDiscount } from "../pricing";
import { matchesQuery, searchScore } from "../search";
import type { Cents, DiscountRule, Product, ProductView, SessionUser } from "../types";

/** A product as this viewer sees it: alias resolved, their unit price when discounted. */
export interface StorefrontProduct extends ProductView {
  /** Unit price after the viewer's best discount; null when no discount applies. */
  yourUnitCents: Cents | null;
}

export function viewFor(p: Product, aliases: AliasMap, rules: DiscountRule[]): StorefrontProduct {
  const alias = aliases.get(p.sku);
  const d = rules.length ? bestDiscount(p.priceCents, p.category, rules) : { discountUnitCents: 0 };
  return {
    ...p,
    aliasSku: alias?.aliasSku ?? null,
    aliasName: alias?.aliasName ?? null,
    yourUnitCents: d.discountUnitCents > 0 ? p.priceCents - d.discountUnitCents : null,
  };
}

const viewerContext = cache(async (user: SessionUser | null) => {
  const [aliases, ctx] = await Promise.all([
    loadAliasesForUser(user),
    user ? loadPricingContext(user) : Promise.resolve({ discountRules: [] as DiscountRule[] }),
  ]);
  return { aliases, rules: ctx.discountRules };
});

async function readProducts(user: SessionUser | null, where: string, params: unknown[]): Promise<Product[]> {
  const rows = await withUser(user?.id ?? null, (db) =>
    q(db, `select ${PRODUCT_COLUMNS} from public.products where active and ${where} order by category nulls last, name`, params),
  );
  return rows.map(mapProduct);
}

export interface PartFilters {
  q?: string | null;
  category?: string | null;
}

/** Parts catalogue, alias-aware search (sku, name, category, description, alias sku/name). */
export async function listParts(filters: PartFilters, user: SessionUser | null): Promise<StorefrontProduct[]> {
  const category = filters.category?.trim() || null;
  const [products, { aliases, rules }] = await Promise.all([
    category
      ? readProducts(user, "kind = 'part' and category = $1", [category])
      : readProducts(user, "kind = 'part'", []),
    viewerContext(user),
  ]);
  const views = products.map((p) => viewFor(p, aliases, rules));
  return filterAndRank(views, filters.q ?? "");
}

/** Pure: filter by query and order by relevance (stable for ties). */
export function filterAndRank<T extends StorefrontProduct>(items: T[], query: string): T[] {
  const qs = query.trim();
  if (!qs) return items;
  return items
    .map((item, i) => ({ item, i, score: searchScore(item, qs) }))
    .filter(({ item }) => matchesQuery(item, qs))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map(({ item }) => item);
}

export async function getPartBySku(sku: string, user: SessionUser | null): Promise<StorefrontProduct | null> {
  const [products, { aliases, rules }] = await Promise.all([
    readProducts(user, "kind = 'part' and sku = $1", [sku]),
    viewerContext(user),
  ]);
  return products[0] ? viewFor(products[0], aliases, rules) : null;
}

export async function listMachines(user: SessionUser | null): Promise<StorefrontProduct[]> {
  const [products, { aliases }] = await Promise.all([readProducts(user, "kind = 'machine'", []), viewerContext(user)]);
  // Machines are inquiry-only: list price, no per-viewer discount shown.
  return products.map((p) => viewFor(p, aliases, []));
}

export async function getMachineBySlug(slug: string, user: SessionUser | null): Promise<StorefrontProduct | null> {
  const [products, { aliases }] = await Promise.all([
    readProducts(user, "kind = 'machine' and slug = $1", [slug]),
    viewerContext(user),
  ]);
  return products[0] ? viewFor(products[0], aliases, []) : null;
}

/** Distinct categories of active parts. */
export async function listCategories(user: SessionUser | null): Promise<string[]> {
  const rows = await withUser(user?.id ?? null, (db) =>
    q<{ category: string }>(
      db,
      "select distinct category from public.products where active and kind = 'part' and category is not null order by category",
    ),
  );
  return rows.map((r) => r.category);
}

/** Newest products.synced_at (ISO), or null when the catalogue is empty. */
export async function latestSync(user: SessionUser | null): Promise<string | null> {
  const row = await withUser(user?.id ?? null, (db) =>
    q1<{ at: Date | string | null }>(db, "select max(synced_at) as at from public.products"),
  );
  if (!row?.at) return null;
  return row.at instanceof Date ? row.at.toISOString() : String(row.at);
}
