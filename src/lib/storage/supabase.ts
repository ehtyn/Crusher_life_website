// Supabase Storage provider (service-role key; buckets come from the storage migration).
import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "../env";
import type { Bucket, StorageProvider } from "./types";

export function createSupabaseStorage(): StorageProvider {
  let client: SupabaseClient | null = null;
  function sb(): SupabaseClient {
    if (!client) {
      const url = env.supabaseUrl;
      const key = env.supabaseServiceRoleKey;
      if (!url || !key) {
        throw new Error("Supabase storage needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
      }
      client = createClient(url, key, { auth: { persistSession: false } });
    }
    return client;
  }
  return {
    mode: "supabase",
    async put(bucket: Bucket, path, bytes, contentType, opts) {
      // cacheControl is a string of seconds (sent as `max-age=<n>`). Default stays 3600 when unset.
      const { error } = await sb()
        .storage.from(bucket)
        .upload(path, bytes, {
          contentType,
          upsert: true,
          ...(opts?.cacheControlSeconds ? { cacheControl: String(opts.cacheControlSeconds) } : {}),
        });
      if (error) throw new Error(`Storage upload failed: ${error.message}`);
      return { path };
    },
    publicUrl(bucket, path) {
      return sb().storage.from(bucket).getPublicUrl(path).data.publicUrl;
    },
    async signedUrl(bucket, path, expiresInSeconds) {
      const { data, error } = await sb().storage.from(bucket).createSignedUrl(path, expiresInSeconds);
      if (error || !data) throw new Error(`Could not sign URL: ${error?.message ?? "unknown"}`);
      return data.signedUrl;
    },
  };
}
