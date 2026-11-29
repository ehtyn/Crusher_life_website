// File storage contract. STORAGE_PROVIDER=local (default: .local/uploads, served by
// /api/files/[...path]) | supabase (Supabase Storage buckets from the storage migration).
export type Bucket = "product-photos" | "inquiry-files";

export interface PutOptions {
  /** Browser/CDN cache lifetime in seconds, for providers that store it (Supabase). Only for immutable names. */
  cacheControlSeconds?: number;
}

export interface StorageProvider {
  readonly mode: "local" | "supabase";
  /** Store bytes; returns the stored path (bucket-relative). */
  put(bucket: Bucket, path: string, bytes: Uint8Array, contentType: string, opts?: PutOptions): Promise<{ path: string }>;
  /** Public URL for product photos. inquiry-files are private and have no public URL. */
  publicUrl(bucket: "product-photos", path: string): string;
  /** Short-lived URL for a private file (admin download). */
  signedUrl(bucket: Bucket, path: string, expiresInSeconds: number): Promise<string>;
}
