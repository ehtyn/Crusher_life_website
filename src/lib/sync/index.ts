// Inventory sync: Acrium -> local `products` table. Pages never call Acrium; this does.
// Order of work: (1) record a sync_runs row, (2) fetch ALL pages, (3) resolve any changed
// image URLs, (4) write everything in ONE transaction. A failure at any step before (4)
// leaves the last good copy untouched.
import "server-only";
import { createHash } from "node:crypto";
import { kindFromCategory, slugForSku } from "../catalog";
import { withService, q } from "../db";
import { AcriumError, type AcriumClient, type AcriumProduct } from "../acrium/types";

export { getSyncStatus, type SyncStatus } from "./status";

export interface SyncResult {
  ok: boolean;
  runId: string;
  itemsSeen: number;
  upserted: number;
  deactivated: number;
  skipped: number;
  error: string | null;
  retryAfterSeconds: number | null;
}

export interface SyncOptions {
  now?: Date;
  /** Copy a (temporary) Acrium image URL into our storage; return the permanent URL or null. */
  copyImage?: (url: string, sku: string, index: number) => Promise<string | null>;
}

const MAX_PAGES = 200;

const EXT_BY_TYPE: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif" };

/**
 * Default copy: site-local URLs (fake/local) are kept as-is. Signed Acrium URLs (valid 15
 * minutes) are downloaded right away into the product-photos bucket; only the stored public
 * URL is kept, never the signed one. Any failure stores nothing.
 */
const defaultCopyImage: NonNullable<SyncOptions["copyImage"]> = async (url, sku, index) => {
  if (url.startsWith("/")) return url;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return null;
    const contentType = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    const ext = EXT_BY_TYPE[contentType];
    if (!ext) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length === 0) return null;
    const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 12);
    const { getStorage } = await import("../storage");
    const storage = getStorage();
    const { path } = await storage.put("product-photos", `${slugForSku(sku) || "item"}/${index}-${hash}.${ext}`, bytes, contentType);
    return storage.publicUrl("product-photos", path);
  } catch {
    return null;
  }
};

interface ExistingRow {
  sku: string;
  slug: string;
  image_paths: string[];
  image_urls: string[];
}

const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

function validDate(s: string | null): string | null {
  if (!s) return null;
  const t = Date.parse(s);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

async function fetchAll(acrium: AcriumClient): Promise<{ items: AcriumProduct[]; skipped: number }> {
  const bySku = new Map<string, AcriumProduct>();
  let skipped = 0;
  let cursor: string | null = null;
  for (let page = 0; ; page++) {
    if (page >= MAX_PAGES) throw new Error(`sync aborted: more than ${MAX_PAGES} pages`);
    const res = await acrium.listProducts(cursor ? { limit: 500, cursor } : { limit: 500 });
    skipped += res.skipped.length;
    for (const p of res.items) bySku.set(p.sku, p);
    if (!res.nextCursor || res.nextCursor === cursor) break;
    cursor = res.nextCursor;
  }
  return { items: [...bySku.values()], skipped };
}

/** Image URLs for products whose image paths changed. Never throws. */
async function resolveImages(
  acrium: AcriumClient,
  items: AcriumProduct[],
  existing: Map<string, ExistingRow>,
  copyImage: NonNullable<SyncOptions["copyImage"]>,
): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  let rateLimited = false;
  for (const p of items) {
    if (rateLimited) break;
    const prev = existing.get(p.sku);
    // Only when paths change: a path with no image (404) is not retried every sync (rate limit).
    const changed = !prev || !sameList(prev.image_paths, p.imagePaths);
    if (!changed) continue;
    const urls: string[] = [];
    for (let i = 0; i < p.imagePaths.length; i++) {
      try {
        const { url } = await acrium.getImageUrl(p.imagePaths[i]);
        const stored = await copyImage(url, p.sku, i);
        if (stored) urls.push(stored);
      } catch (e) {
        if (e instanceof AcriumError && e.code === "rate_limited") {
          rateLimited = true;
          break;
        }
      }
    }
    if (rateLimited && urls.length === 0 && prev) continue; // keep what we had
    out.set(p.sku, urls);
  }
  return out;
}

export async function syncProducts(acrium: AcriumClient, opts: SyncOptions = {}): Promise<SyncResult> {
  const now = opts.now ?? new Date();
  const copyImage = opts.copyImage ?? defaultCopyImage;
  const runId = (await withService((db) => q<{ id: string }>(db, "insert into sync_runs (started_at) values ($1) returning id", [now.toISOString()])))[0].id;

  const result: SyncResult = { ok: false, runId, itemsSeen: 0, upserted: 0, deactivated: 0, skipped: 0, error: null, retryAfterSeconds: null };

  try {
    const { items, skipped } = await fetchAll(acrium);
    result.itemsSeen = items.length;
    result.skipped = skipped;

    const existingRows = await withService((db) => q<ExistingRow>(db, "select sku, slug, image_paths, image_urls from products"));
    if (items.length === 0 && existingRows.length > 0) {
      throw new Error("Acrium returned no products; keeping the existing copy");
    }
    const existing = new Map(existingRows.map((r) => [r.sku, r]));
    const imageUrls = await resolveImages(acrium, items, existing, copyImage);

    const counts = await withService(async (db) => {
      const slugOwner = new Map<string, string>(); // slug -> sku
      for (const r of await q<{ sku: string; slug: string }>(db, "select sku, slug from products")) slugOwner.set(r.slug, r.sku);

      let upserted = 0;
      for (const p of items) {
        let slug = existing.get(p.sku)?.slug;
        if (!slug) {
          const base = slugForSku(p.sku) || "item";
          slug = base;
          for (let n = 2; slugOwner.has(slug) && slugOwner.get(slug) !== p.sku; n++) slug = `${base}-${n}`;
        }
        slugOwner.set(slug, p.sku);

        const prev = existing.get(p.sku);
        const urls = imageUrls.get(p.sku) ?? prev?.image_urls ?? [];
        await db.query(
          `insert into products (sku, acrium_sku_id, name, description, price_cents, currency, quantity, unit, category, kind, slug,
             image_paths, image_urls, location, low_stock_threshold, acrium_updated_at, active, synced_at)
           values ($1,$2,$3,$4,$5,'USD',$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15,true,$16)
           on conflict (sku) do update set
             acrium_sku_id = excluded.acrium_sku_id, name = excluded.name, description = excluded.description,
             price_cents = excluded.price_cents, quantity = excluded.quantity, unit = excluded.unit,
             category = excluded.category, kind = excluded.kind, image_paths = excluded.image_paths,
             image_urls = excluded.image_urls, location = excluded.location,
             low_stock_threshold = excluded.low_stock_threshold, acrium_updated_at = excluded.acrium_updated_at,
             active = true, synced_at = excluded.synced_at`,
          [
            p.sku, p.skuId, p.name, p.description, p.priceCents, p.quantity, p.unit, p.category, kindFromCategory(p.category), slug,
            p.imagePaths, urls, p.location === null || p.location === undefined ? null : JSON.stringify(p.location),
            p.lowStockThreshold, validDate(p.updatedAt), now.toISOString(),
          ],
        );
        upserted++;
      }

      const seen = items.map((p) => p.sku);
      const deact = await db.query("update products set active = false where active and not (sku = any($1::text[]))", [seen]);
      return { upserted, deactivated: deact.rowCount ?? 0 };
    });

    result.upserted = counts.upserted;
    result.deactivated = counts.deactivated;
    result.ok = true;
  } catch (e) {
    result.error = e instanceof Error ? e.message : "unknown sync error";
    if (e instanceof AcriumError) result.retryAfterSeconds = e.retryAfterSeconds;
  }

  try {
    await withService((db) =>
      db.query("update sync_runs set finished_at = now(), ok = $2, items_seen = $3, error = $4 where id = $1", [runId, result.ok, result.itemsSeen, result.error]),
    );
  } catch (e) {
    result.ok = false;
    result.error = result.error ?? (e instanceof Error ? e.message : "could not record sync run");
  }
  return result;
}
