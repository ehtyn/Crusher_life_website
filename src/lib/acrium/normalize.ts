// STUB (Phase 0). Implemented by the Acrium connector worker.
import type { AcriumProduct } from "./types";

export type NormalizeResult = { ok: true; product: AcriumProduct } | { ok: false; reason: string };

export function normalizeProductRow(_raw: unknown): NormalizeResult {
  throw new Error("not implemented");
}
