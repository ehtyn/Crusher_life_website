// Local only: drop and recreate the database in DATABASE_URL, then apply the Supabase
// shim and every migration in order. Refuses to touch anything that is not localhost.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";

const url = new URL(process.env.DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/crusher_life");
if (!["localhost", "127.0.0.1", "::1", "postgres"].includes(url.hostname) && process.env.ALLOW_REMOTE_RESET !== "1") {
  console.error(`Refusing to reset non-local database host ${url.hostname}`);
  process.exit(1);
}
const dbName = url.pathname.replace(/^\//, "") || "crusher_life";
if (!/^[a-z0-9_]+$/i.test(dbName)) throw new Error(`bad database name ${dbName}`);

async function main() {
  const adminUrl = new URL(url.toString());
  adminUrl.pathname = "/postgres";
  const admin = new Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  await admin.query(`select pg_terminate_backend(pid) from pg_stat_activity where datname = $1 and pid <> pg_backend_pid()`, [dbName]);
  await admin.query(`drop database if exists "${dbName}"`);
  await admin.query(`create database "${dbName}"`);
  await admin.end();

  const db = new Client({ connectionString: url.toString() });
  await db.connect();
  const root = path.resolve(__dirname, "..", "supabase");
  await db.query(readFileSync(path.join(root, "local", "auth_shim.sql"), "utf8"));
  const migrations = readdirSync(path.join(root, "migrations")).filter((f) => f.endsWith(".sql")).sort();
  for (const f of migrations) {
    await db.query(readFileSync(path.join(root, "migrations", f), "utf8"));
    console.log(`applied ${f}`);
  }
  await db.end();
  console.log(`database ${dbName} ready`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
