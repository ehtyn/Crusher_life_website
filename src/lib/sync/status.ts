import "server-only";
import { q, withService } from "../db";

export interface SyncStatus {
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  failingSince: string | null;
  stale: boolean;
}

const STALE_MS = 30 * 60 * 1000;

const iso = (v: unknown): string | null => (v == null ? null : v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString());

/** Summary of recent sync runs for /api/health and the storefront "stock updated" line. */
export async function getSyncStatus(opts: { now?: Date } = {}): Promise<SyncStatus> {
  const now = opts.now ?? new Date();
  return withService(async (db) => {
    const finished = await q<{ started_at: Date; finished_at: Date; ok: boolean; error: string | null }>(
      db,
      "select started_at, finished_at, ok, error from sync_runs where finished_at is not null order by started_at desc limit 1",
    );
    const lastSuccess = await q<{ finished_at: Date }>(db, "select finished_at from sync_runs where ok order by finished_at desc limit 1");
    const lastSuccessAt = iso(lastSuccess[0]?.finished_at);
    const latest = finished[0];

    let failingSince: string | null = null;
    if (latest && !latest.ok) {
      const first = await q<{ started_at: Date }>(
        db,
        "select started_at from sync_runs where ok = false and ($1::timestamptz is null or started_at > (select max(started_at) from sync_runs where ok)) order by started_at asc limit 1",
        [lastSuccessAt],
      );
      failingSince = iso(first[0]?.started_at);
    }

    return {
      lastRunAt: iso(latest?.finished_at),
      lastSuccessAt,
      lastError: latest && !latest.ok ? latest.error : null,
      failingSince,
      stale: !lastSuccessAt || now.getTime() - new Date(lastSuccessAt).getTime() > STALE_MS,
    };
  });
}
