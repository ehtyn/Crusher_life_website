import "server-only";
import path from "node:path";
import { env } from "../env";
import { createLocalStorage } from "./local";
import { createSupabaseStorage } from "./supabase";
import type { StorageProvider } from "./types";

export * from "./types";

declare global {
  var __clStorage: StorageProvider | undefined;
}

export function getStorage(): StorageProvider {
  if (!globalThis.__clStorage) {
    globalThis.__clStorage =
      env.storageMode === "supabase"
        ? createSupabaseStorage()
        : createLocalStorage(path.join(process.cwd(), ".local", "uploads"));
  }
  return globalThis.__clStorage;
}
