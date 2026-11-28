// Pure pagination helpers for the parts catalogue. Unit-tested.
export const PARTS_PAGE_SIZE = 24;

/** Parse a raw `page` param to an integer >= 1. Anything invalid becomes 1. */
export function parsePage(raw: string | null | undefined): number {
  const s = (raw ?? "").trim();
  if (!/^\d{1,9}$/.test(s)) return 1;
  return Math.max(1, Number(s));
}

export function pageCount(total: number, pageSize = PARTS_PAGE_SIZE): number {
  return Math.max(1, Math.ceil(Math.max(0, total) / pageSize));
}

/** Clamp a requested page into 1..pageCount. */
export function clampPage(page: number, total: number, pageSize = PARTS_PAGE_SIZE): number {
  const n = Number.isFinite(page) ? Math.floor(page) : 1;
  return Math.min(Math.max(1, n), pageCount(total, pageSize));
}

/** `/parts` URL preserving q and category; page 1 is the bare URL (no page param). */
export function partsHref(opts: { q?: string | null; category?: string | null; page?: number }): string {
  const p = new URLSearchParams();
  if (opts.q) p.set("q", opts.q);
  if (opts.category) p.set("category", opts.category);
  if (opts.page && opts.page > 1) p.set("page", String(opts.page));
  const s = p.toString();
  return s ? `/parts?${s}` : "/parts";
}
