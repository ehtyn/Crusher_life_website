// STUB (Phase 0). Implemented by the storage/inquiries worker.
import "server-only";
import type { StorageProvider } from "./types";

export * from "./types";

export function getStorage(): StorageProvider {
  throw new Error("not implemented");
}
