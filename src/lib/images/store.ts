// Derive + store a photo: two content-addressed WebP files in product-photos, nothing else.
// The original is never written. Names embed the content hash, so they are safe to cache forever.
import "server-only";
import type { StorageProvider } from "../storage/types";
import { makeDerivatives } from "./derive";

export const PHOTO_CACHE_CONTROL_SECONDS = 31_536_000; // one year; names are immutable

export interface StoredPhoto {
  thumbUrl: string;
  detailUrl: string;
  thumbPath: string;
  detailPath: string;
  thumbBytes: number;
  detailBytes: number;
}

/** `prefix` is a safe relative folder/name stem such as "cl-mc-cone/0". Throws ImageRejected on bad input. */
export async function storePhoto(storage: StorageProvider, prefix: string, input: Uint8Array): Promise<StoredPhoto> {
  const { thumb, detail } = await makeDerivatives(input);
  const thumbPath = `${prefix}-${thumb.hash}-${thumb.width}w.webp`;
  const detailPath = `${prefix}-${detail.hash}-${detail.width}w.webp`;
  const opts = { cacheControlSeconds: PHOTO_CACHE_CONTROL_SECONDS };
  await storage.put("product-photos", thumbPath, thumb.bytes, thumb.contentType, opts);
  await storage.put("product-photos", detailPath, detail.bytes, detail.contentType, opts);
  return {
    thumbUrl: storage.publicUrl("product-photos", thumbPath),
    detailUrl: storage.publicUrl("product-photos", detailPath),
    thumbPath,
    detailPath,
    thumbBytes: thumb.bytes.byteLength,
    detailBytes: detail.bytes.byteLength,
  };
}
