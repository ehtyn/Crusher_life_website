// Local only: load fake-Acrium inventory through the real sync path, then demo fixtures.
import { createFakeAcrium } from "../src/lib/acrium/fake";
import { getPool, withService } from "../src/lib/db";
import { syncProducts } from "../src/lib/sync";
import { seedFixtures, SEED_PASSWORD } from "./seed-data";

const host = new URL(process.env.DATABASE_URL ?? "postgresql://localhost/crusher_life").hostname;
if (!["localhost", "127.0.0.1", "::1", "postgres"].includes(host)) {
  console.error(`Refusing to seed non-local database host ${host}`);
  process.exit(1);
}

async function main() {
  const sync = await syncProducts(createFakeAcrium());
  if (!sync.ok) throw new Error(`sync failed: ${sync.error}`);
  console.log(`synced ${sync.upserted} products`);
  await withService((db) => seedFixtures(db));
  console.log(`seeded fixtures; every demo account uses password "${SEED_PASSWORD}"`);
  await getPool().end();
}

main().catch(async (e) => {
  console.error(e);
  await getPool().end().catch(() => {});
  process.exit(1);
});
