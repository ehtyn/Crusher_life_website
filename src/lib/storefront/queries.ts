// Storefront reads. Products are public-read under RLS, so every read runs as the viewer.
import "server-only";
import { cache } from "react";
import { loadAliasesForUser, type AliasMap } from "../aliases";
import { q, q1, withUser } from "../db";
import { mapProduct, PRODUCT_COLUMNS } from "../db/mappers";
import { loadPricingContext } from "../checkout/quote";
import { bestDiscount } from "../pricing";
import { clampPage, pageCount as pageCountOf, PARTS_PAGE_SIZE } from "../pagination";
import { matchesQuery, norm, searchScore } from "../search";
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

export interface PartsPage {
  items: StorefrontProduct[];
  /** Total rows matching the filters across all pages. */
  total: number;
  /** The page actually served (requested page clamped into range). */
  page: number;
  pageCount: number;
}

const compactSql = (expr: string) => `regexp_replace(lower(${expr}), '[^a-z0-9]+', '', 'g')`;

/**
 * Parts catalogue page, alias-aware search (sku, name, category, description, alias sku/name).
 * Filtering, relevance ordering and paging all happen in SQL (same matching rules as
 * matchesQuery/searchScore in lib/search.ts). The viewer's workspace aliases are joined in,
 * so search by alias works without loading the catalogue into JS. Ordering is deterministic:
 * relevance, category, name, sku.
 */
export async function listPartsPage(
  filters: PartFilters,
  requestedPage: number,
  user: SessionUser | null,
  pageSize = PARTS_PAGE_SIZE,
): Promise<PartsPage> {
  const category = filters.category?.trim() || null;
  const query = (filters.q ?? "").trim();
  const normq = norm(query);
  const words = normq.split(" ").filter(Boolean);
  const qn = normq.replace(/ /g, "");

  const haystack = compactSql(
    "concat_ws(' ', p.sku, p.name, coalesce(p.category, ''), coalesce(p.description, ''), coalesce(a.alias_sku, ''), coalesce(a.alias_name, ''))",
  );
  // Anonymous and workspace-less viewers have no aliases (and anon has no grant on the table).
  const from = user?.workspaceId
    ? `from public.products p left join public.sku_aliases a on a.sku = p.sku and a.workspace_id = $1::uuid`
    : `from public.products p cross join (select null::text as alias_sku, null::text as alias_name, $1::uuid as ws) a`;
  const where = `p.active and p.kind = 'part'
    and ($2::text is null or p.category = $2)
    and (cardinality($3::text[]) = 0 or (select bool_and(position(w in ${haystack}) > 0) from unnest($3::text[]) w))`;
  const skuC = compactSql("p.sku");
  const aliasC = compactSql("coalesce(a.alias_sku, '')");
  const score = `case
    when $4::text = '' then 0
    when ${skuC} = $4 or (${aliasC} <> '' and ${aliasC} = $4) then 100
    when starts_with(${skuC}, $4) or (${aliasC} <> '' and starts_with(${aliasC}, $4)) then 50
    when position($5::text in trim(regexp_replace(lower(p.name), '[^a-z0-9]+', ' ', 'g'))) > 0 then 20
    else 1 end`;
  const base = [user?.workspaceId ?? null, category, words, qn, normq];

  const { rows, total, page } = await withUser(user?.id ?? null, async (db) => {
    const c = await q1<{ n: string }>(db, `select count(*) n ${from} where ${where}`, base.slice(0, 3));
    const total = Number(c?.n ?? 0);
    const page = clampPage(requestedPage, total, pageSize);
    const rows = await q(
      db,
      `select ${PRODUCT_COLUMNS.split(", ").map((col) => `p.${col}`).join(", ")}, ${score} as score
       ${from} where ${where}
       order by score desc, p.category nulls last, p.name, p.sku
       limit $6 offset $7`,
      [...base, pageSize, (page - 1) * pageSize],
    );
    return { rows, total, page };
  });
  const { aliases, rules } = await viewerContext(user);
  return {
    items: rows.map(mapProduct).map((p) => viewFor(p, aliases, rules)),
    total,
    page,
    pageCount: pageCountOf(total, pageSize),
  };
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
