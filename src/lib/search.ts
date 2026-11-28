// Catalogue search matching, alias-aware. Pure: unit-tested.
export interface Searchable {
  sku: string;
  name: string;
  description: string | null;
  category: string | null;
  aliasSku?: string | null;
  aliasName?: string | null;
}

export function norm(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** Every word of the query must appear in sku, name, category, description, alias sku or alias name. */
export function matchesQuery(item: Searchable, query: string): boolean {
  const words = norm(query).split(" ").filter(Boolean);
  if (words.length === 0) return true;
  const haystack = norm(
    [item.sku, item.name, item.category ?? "", item.description ?? "", item.aliasSku ?? "", item.aliasName ?? ""].join(" "),
  );
  const compact = haystack.replace(/ /g, "");
  return words.every((w) => haystack.includes(w) || compact.includes(w));
}

/** Higher is better: exact sku/alias hits first, then name hits. */
export function searchScore(item: Searchable, query: string): number {
  const qn = norm(query).replace(/ /g, "");
  if (!qn) return 0;
  const sku = norm(item.sku).replace(/ /g, "");
  const alias = norm(item.aliasSku ?? "").replace(/ /g, "");
  if (sku === qn || (alias && alias === qn)) return 100;
  if (sku.startsWith(qn) || (alias && alias.startsWith(qn))) return 50;
  if (norm(item.name).includes(norm(query))) return 20;
  return 1;
}
