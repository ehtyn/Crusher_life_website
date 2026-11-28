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
  photoOverrideUrl: string | null;
}

/** photoOverrideUrl, then imageUrls[0], then the category render. Deduplicated, empties dropped. */
export function imageSourcesFor(p: ImageFields, base = MODELS_BASE): string[] {
  const slug = mediaSlugForProduct(p.category, p.name);
  const list = [p.photoOverrideUrl, p.imageUrls[0], slug ? modelStill(slug, base) : null];
  return [...new Set(list.filter((s): s is string => typeof s === "string" && s.trim().length > 0))];
}

/** Label shown on the CSS placeholder. */
export function placeholderLabel(category: string | null): string {
  return categoryLabel(category);
}
