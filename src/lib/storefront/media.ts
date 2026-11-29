// Pure: which image URLs to try for a product, in priority order. Unit-tested.
import { categoryLabel, mediaSlugForProduct, type MediaSlug } from "../catalog";

export const MODELS_BASE = "/media/models";

export function modelStill(slug: MediaSlug, base = MODELS_BASE): string {
  return `${base}/${slug}.webp`;
}

export function modelTurntable(slug: MediaSlug, base = MODELS_BASE): { webm: string; mp4: string } {
  return { webm: `${base}/${slug}-turn.webm`, mp4: `${base}/${slug}-turn.mp4` };
}

interface ImageFields {
  name: string;
  category: string | null;
  imageUrls: string[];
  imageThumbUrls?: string[];
  photoOverrideUrl: string | null;
  photoOverrideThumbUrl?: string | null;
}

/**
 * photoOverrideUrl, then imageUrls[0], then the category render. Deduplicated, empties dropped.
 * variant "thumb" (listing cards) prefers each photo's thumbnail and falls back to its detail
 * URL (rows synced before derivatives existed); "detail" (product pages) uses the detail URL.
 */
export function imageSourcesFor(p: ImageFields, base = MODELS_BASE, variant: "thumb" | "detail" = "detail"): string[] {
  const slug = mediaSlugForProduct(p.category, p.name);
  const thumb = variant === "thumb";
  const list = [
    thumb ? p.photoOverrideThumbUrl || p.photoOverrideUrl : p.photoOverrideUrl,
    thumb ? p.imageThumbUrls?.[0] || p.imageUrls[0] : p.imageUrls[0],
    slug ? modelStill(slug, base) : null,
  ];
  return [...new Set(list.filter((s): s is string => typeof s === "string" && s.trim().length > 0))];
}

/** Label shown on the CSS placeholder. */
export function placeholderLabel(category: string | null): string {
  return categoryLabel(category);
}
