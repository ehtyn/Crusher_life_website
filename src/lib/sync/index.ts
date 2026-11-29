// Inventory sync: Acrium -> local `products` table. Pages never call Acrium; this does.
// Order of work: (1) record a sync_runs row, (2) fetch ALL pages, (3) resolve any changed
// image URLs, (4) write everything in ONE transaction. A failure at any step before (4)
// leaves the last good copy untouched.
import "server-only";
import { kindFromCategory, slugForSku } from "../catalog";
import { withService, q } from "../db";
import { errorDetail } from "../acrium/errors";
import { AcriumError, type AcriumClient, type AcriumProduct } from "../acrium/types";
import { MAX_INPUT_BYTES } from "../images/derive";
import { storePhoto } from "../images/store";
import type { StorageProvider } from "../storage/types";

export { getSyncStatus, type SyncStatus } from "./status";

export interface SyncResult {
  ok: boolean;
  runId: string;
  itemsSeen: number;
  upserted: number;
  deactivated: number;
  skipped: number;
  /** Photos downloaded and re-encoded this run (0 when nothing changed). */
  imagesStored: number;
  /** Photos that could not be used (corrupt, too large, download failed); the product syncs without them. */
  imageErrors: { sku: string; index: number; reason: string }[];
  error: string | null;
  retryAfterSeconds: number | null;
}

/** One stored photo: `url` is the detail image, `thumbUrl` the card thumbnail. */
export interface CopiedImage {
  url: string;
  thumbUrl: string;
}

export interface SyncOptions {
  now?: Date;
  /**
   * Copy a (temporary) Acrium image URL into our storage as a thumbnail + detail pair.
   * Throw (or return null) to skip that photo; the sync carries on without it.
   */
  copyImage?: (url: string, sku: string, index: number) => Promise<CopiedImage | null>;
  /** Storage used by the default copyImage (tests inject a counting one). */
  storage?: StorageProvider;
}

const MAX_PAGES = 200;
const DOWNLOAD_TIMEOUT_MS = 20_000;

/** Download with a byte cap enforced while streaming, so a hostile or huge file cannot fill memory. */
async function download(url: string): Promise<Uint8Array> {
  const res = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`download failed (${res.status})`);
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_INPUT_BYTES) throw new Error("image file too large");
  if (!res.body) throw new Error("empty response");
  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_INPUT_BYTES) {
      await reader.cancel();
      throw new Error("image file too large");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/**
 * Default copy: site-local URLs (fake/local renders under /media) are already small and are kept
 * as-is. Signed Acrium URLs (valid 15 minutes) are downloaded right away, re-encoded to a
 * thumbnail + detail WebP and stored in product-photos; the original bytes are never stored and
 * the signed URL is never kept. File names embed the content hash, so a changed photo gets new names.
 */
function makeDefaultCopyImage(storageOverride?: StorageProvider): NonNullable<SyncOptions["copyImage"]> {
  return async (url, sku, index) => {
    if (url.startsWith("/")) return { url, thumbUrl: url };
    const bytes = await download(url);
    const storage = storageOverride ?? (await import("../storage")).getStorage();
    const stored = await storePhoto(storage, `${slugForSku(sku) || "item"}/${index}`, bytes);
    return { url: stored.detailUrl, thumbUrl: stored.thumbUrl };
  };
}

interface ExistingRow {
  sku: string;
  slug: string;
  image_paths: string[];
  image_urls: string[];
  image_thumb_urls: string[];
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

interface ResolvedImages {
  urls: string[];
  thumbUrls: string[];
}

/** Image URLs for products whose image paths changed. Never throws; a bad photo is logged and skipped. */
async function resolveImages(
  acrium: AcriumClient,
  items: AcriumProduct[],
  existing: Map<string, ExistingRow>,
  copyImage: NonNullable<SyncOptions["copyImage"]>,
  result: SyncResult,
): Promise<Map<string, ResolvedImages>> {
  const out = new Map<string, ResolvedImages>();
  let rateLimited = false;
  for (const p of items) {
    if (rateLimited) break;
    const prev = existing.get(p.sku);
    // Only when paths change: a path with no image (404) or an unusable one is not retried every sync.
    // Quantity/price edits change updated_at but not the paths, so they never trigger image work.
    const changed = !prev || !sameList(prev.image_paths, p.imagePaths);
    if (!changed) continue;
    const resolved: ResolvedImages = { urls: [], thumbUrls: [] };
    for (let i = 0; i < p.imagePaths.length; i++) {
      try {
        const { url } = await acrium.getImageUrl(p.imagePaths[i]);
        const stored = await copyImage(url, p.sku, i);
        if (stored) {
          resolved.urls.push(stored.url);
          resolved.thumbUrls.push(stored.thumbUrl);
          if (!url.startsWith("/")) result.imagesStored++;
        }
      } catch (e) {
        if (e instanceof AcriumError && e.code === "rate_limited") {
          rateLimited = true;
          break;
        }
        const reason = e instanceof Error ? e.message : "unknown image error";
        if (errorDetail(e) !== "image_not_found") {
          console.warn(`[sync] photo skipped for ${p.sku} (#${i}): ${reason}`);
          result.imageErrors.push({ sku: p.sku, index: i, reason });
        }
      }
    }
    if (rateLimited && resolved.urls.length === 0 && prev) continue; // keep what we had
    out.set(p.sku, resolved);
  }
  return out;
}

export async function syncProducts(acrium: AcriumClient, opts: SyncOptions = {}): Promise<SyncResult> {
  const now = opts.now ?? new Date();
  const copyImage = opts.copyImage ?? makeDefaultCopyImage(opts.storage);
  const runId = (await withService((db) => q<{ id: string }>(db, "insert into sync_runs (started_at) values ($1) returning id", [now.toISOString()])))[0].id;

  const result: SyncResult = { ok: false, runId, itemsSeen: 0, upserted: 0, deactivated: 0, skipped: 0, imagesStored: 0, imageErrors: [], error: null, retryAfterSeconds: null };

  try {
    const { items, skipped } = await fetchAll(acrium);
    result.itemsSeen = items.length;
    result.skipped = skipped;

    const existingRows = await withService((db) => q<ExistingRow>(db, "select sku, slug, image_paths, image_urls, image_thumb_urls from products"));
    if (items.length === 0 && existingRows.length > 0) {
      throw new Error("Acrium returned no products; keeping the existing copy");
    }
    const existing = new Map(existingRows.map((r) => [r.sku, r]));
    const imageUrls = await resolveImages(acrium, items, existing, copyImage, result);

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
        const resolved = imageUrls.get(p.sku);
        const urls = resolved?.urls ?? prev?.image_urls ?? [];
        const thumbUrls = resolved?.thumbUrls ?? prev?.image_thumb_urls ?? [];
        await db.query(
          `insert into products (sku, acrium_sku_id, name, description, price_cents, currency, quantity, unit, category, kind, slug,
             image_paths, image_urls, location, low_stock_threshold, acrium_updated_at, active, synced_at, image_thumb_urls)
           values ($1,$2,$3,$4,$5,'USD',$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15,true,$16,$17)
           on conflict (sku) do update set
             acrium_sku_id = excluded.acrium_sku_id, name = excluded.name, description = excluded.description,
             price_cents = excluded.price_cents, quantity = excluded.quantity, unit = excluded.unit,
             category = excluded.category, kind = excluded.kind, image_paths = excluded.image_paths,
             image_urls = excluded.image_urls, location = excluded.location,
             low_stock_threshold = excluded.low_stock_threshold, acrium_updated_at = excluded.acrium_updated_at,
             active = true, synced_at = excluded.synced_at, image_thumb_urls = excluded.image_thumb_urls`,
          [
            p.sku, p.skuId, p.name, p.description, p.priceCents, p.quantity, p.unit, p.category, kindFromCategory(p.category), slug,
            p.imagePaths, urls, p.location === null || p.location === undefined ? null : JSON.stringify(p.location),
            p.lowStockThreshold, validDate(p.updatedAt), now.toISOString(), thumbUrls,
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
