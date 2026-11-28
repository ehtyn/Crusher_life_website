// Run one inventory sync with the configured Acrium client (ACRIUM_MODE).
import { getAcrium } from "../src/lib/acrium";
import { getPool } from "../src/lib/db";
import { syncProducts } from "../src/lib/sync";

syncProducts(getAcrium())
  .then(async (r) => {
    console.log(JSON.stringify(r, null, 2));
    await getPool().end();
    process.exit(r.ok ? 0 : 1);
  })
  .catch(async (e) => {
    console.error(e);
    await getPool().end().catch(() => {});
    process.exit(1);
  });
