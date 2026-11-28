// Postgres access. Two ways in:
//   withUser(userId, fn)  - runs as the Supabase `authenticated` (or `anon`) role with the
//                           user's JWT claims set, so RLS policies apply exactly as they
//                           would through the Supabase API.
//   withService(fn)       - runs as the connecting (table-owner) role; bypasses RLS. Only for
//                           trusted server work: sync, webhooks, order creation, auth lookups.
// Both wrap fn in a transaction. In production DATABASE_URL is the Supabase pooler
// (transaction mode); `set local` keeps role and claims scoped to the transaction.
import "server-only";
import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { env } from "../env";

declare global {
  var __clPool: Pool | undefined;
}

export function getPool(): Pool {
  if (!globalThis.__clPool) {
    const url = env.databaseUrl;
    const needsSsl = /supabase\.(co|com)/.test(url) || /sslmode=require/.test(url);
    globalThis.__clPool = new Pool({
      connectionString: url,
      max: Number(process.env.DATABASE_POOL_MAX ?? 5),
      idleTimeoutMillis: 10_000,
      ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
    });
  }
  return globalThis.__clPool;
}

export type Db = PoolClient;

async function inTransaction<T>(setup: (c: PoolClient) => Promise<void>, fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("begin");
    await setup(client);
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (err) {
    try {
      await client.query("rollback");
    } catch {
      // connection already broken; release below discards it
    }
    throw err;
  } finally {
    client.release();
  }
}

/** Run fn as the given user (or anonymous when null), with RLS enforced. */
export function withUser<T>(userId: string | null, fn: (db: Db) => Promise<T>): Promise<T> {
  return inTransaction(async (c) => {
    if (userId) {
      await c.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: userId, role: "authenticated" }),
      ]);
      await c.query("set local role authenticated");
    } else {
      await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ role: "anon" })]);
      await c.query("set local role anon");
    }
  }, fn);
}

/** Run fn as the table owner (RLS bypassed). Trusted server code only. */
export function withService<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  return inTransaction(async () => {}, fn);
}

/** Convenience: run one query and return rows. */
export async function q<R extends QueryResultRow = QueryResultRow>(db: Db, text: string, params: unknown[] = []): Promise<R[]> {
  const res = await db.query<R>(text, params);
  return res.rows;
}

/** Convenience: first row or null. */
export async function q1<R extends QueryResultRow = QueryResultRow>(db: Db, text: string, params: unknown[] = []): Promise<R | null> {
  const res = await db.query<R>(text, params);
  return res.rows[0] ?? null;
}
