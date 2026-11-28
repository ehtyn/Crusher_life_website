// STUB (Phase 0). Implemented by the Acrium connector worker.
import type { AcriumClient } from "../acrium/types";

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

export async function syncProducts(_acrium: AcriumClient, _opts: { now?: Date } = {}): Promise<SyncResult> {
  throw new Error("not implemented");
}
