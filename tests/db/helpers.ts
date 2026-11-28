// Shared DB-test helper: a fresh, uniquely named database per test file.
import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { Client, Pool } from "pg";

export interface TestDb {
  url: string;
  name: string;
  pool: Pool;
  /** Close the pool and drop the database. */
  drop(): Promise<void>;
}

function adminUrl(): URL {
  const u = new URL(process.env.DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/postgres");
  u.pathname = "/postgres";
  return u;
}

export async function createTestDb(label: string): Promise<TestDb> {
  const name = `crusher_test_${label.replace(/[^a-z0-9]/gi, "_").toLowerCase()}_${randomBytes(4).toString("hex")}`;
  const admin = new Client({ connectionString: adminUrl().toString() });
  await admin.connect();
  await admin.query(`create database "${name}"`);
  await admin.end();

  const u = adminUrl();
  u.pathname = `/${name}`;
  const url = u.toString();

  const setup = new Client({ connectionString: url });
  await setup.connect();
  const root = path.resolve(__dirname, "..", "..", "supabase");
  await setup.query(readFileSync(path.join(root, "local", "auth_shim.sql"), "utf8"));
  for (const f of readdirSync(path.join(root, "migrations")).filter((x) => x.endsWith(".sql")).sort()) {
    await setup.query(readFileSync(path.join(root, "migrations", f), "utf8"));
  }
  await setup.end();

  const pool = new Pool({ connectionString: url, max: 4 });
  return {
    url,
    name,
    pool,
    async drop() {
      await pool.end().catch(() => {});
      const a = new Client({ connectionString: adminUrl().toString() });
      await a.connect();
      await a.query("select pg_terminate_backend(pid) from pg_stat_activity where datname = $1", [name]);
      await a.query(`drop database if exists "${name}"`);
      await a.end();
    },
  };
}

/** Point src/lib/db at the test database. Returns a restore function (also ends the app pool). */
export function useTestDb(url: string): () => Promise<void> {
  const prev = process.env.DATABASE_URL;
  process.env.DATABASE_URL = url;
  return async () => {
    await globalThis.__clPool?.end().catch(() => {});
    globalThis.__clPool = undefined;
    if (prev === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prev;
  };
}
