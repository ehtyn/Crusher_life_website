import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createFakeAcrium, fakeAcriumControls } from "@/lib/acrium/fake";
import { AcriumError, type AcriumClient } from "@/lib/acrium/types";
import { createTestDb, useTestDb, type TestDb } from "./helpers";

let db: TestDb;
let restore: () => Promise<void>;
let sync: typeof import("@/lib/sync");

beforeAll(async () => {
  db = await createTestDb("sync");
  restore = useTestDb(db.url);
  sync = await import("@/lib/sync");
  fakeAcriumControls().reset();
});
afterAll(async () => {
  await restore?.();
  await db?.drop();
});

const rows = async (sql: string, params: unknown[] = []) => (await db.pool.query(sql, params)).rows;
const failing = (err: Error): AcriumClient => ({ ...createFakeAcrium(), listProducts: async () => { throw err; } });

describe("syncProducts", () => {
  it("empty status before any run", async () => {
    expect(await sync.getSyncStatus()).toEqual({ lastRunAt: null, lastSuccessAt: null, lastError: null, failingSince: null, stale: true });
  });

  it("first sync creates 41 products with kind, slug, cents", async () => {
    const r = await sync.syncProducts(createFakeAcrium());
    expect(r).toMatchObject({ ok: true, itemsSeen: 41, upserted: 41, deactivated: 0, skipped: 0, error: null });
    expect((await rows("select count(*)::int n from products where active"))[0].n).toBe(41);
    const cone = (await rows("select * from products where sku = 'CL-MC-CONE-300'"))[0];
    expect(cone).toMatchObject({ kind: "machine", slug: "cl-mc-cone-300", price_cents: 38500000, quantity: 1, active: true });
    expect(cone.location).toEqual({ yard: "Main yard", bin: "A-01" });
    expect(cone.image_paths).toEqual(["inventory/crusher-life/cl-mc-cone-300/photo-1.jpg"]);
    expect(cone.image_urls).toHaveLength(1);
    expect((await rows("select price_cents from products where price_cents = 362000")).length).toBeGreaterThan(0);
    expect((await rows("select distinct kind from products order by 1")).map((x) => x.kind)).toEqual(expect.arrayContaining(["machine", "part"]));
    expect((await rows("select * from sync_runs where ok"))[0].items_seen).toBe(41);
  });

  it("second sync picks up a quantity change and does not refetch images", async () => {
    const ctl = fakeAcriumControls();
    ctl.setQuantity("CL-MC-CONE-300", 9);
    const before = ctl.getState().calls.filter((c) => c.requestType === "grab_image_url").length;
    const r = await sync.syncProducts(createFakeAcrium());
    expect(r.ok).toBe(true);
    expect((await rows("select quantity from products where sku = 'CL-MC-CONE-300'"))[0].quantity).toBe(9);
    expect(ctl.getState().calls.filter((c) => c.requestType === "grab_image_url").length).toBe(before);
  });

  it("a failing client keeps previous rows and records a failed run", async () => {
    const r = await sync.syncProducts(failing(new AcriumError("rate_limited", "slow down", 429, 30)));
    expect(r).toMatchObject({ ok: false, error: "slow down", retryAfterSeconds: 30 });
    expect((await rows("select count(*)::int n from products where active"))[0].n).toBe(41);
    const run = (await rows("select * from sync_runs where id = $1", [r.runId]))[0];
    expect(run).toMatchObject({ ok: false, error: "slow down" });
    const other = await sync.syncProducts(failing(new Error("boom")));
    expect(other).toMatchObject({ ok: false, error: "boom" });
  });

  it("status reports the failure streak", async () => {
    const s = await sync.getSyncStatus();
    expect(s.lastError).toBe("boom");
    expect(s.lastSuccessAt).not.toBeNull();
    expect(s.failingSince).not.toBeNull();
    expect(new Date(s.failingSince!).getTime()).toBeGreaterThanOrEqual(new Date(s.lastSuccessAt!).getTime());
    expect(s.stale).toBe(false);
    expect((await sync.getSyncStatus({ now: new Date(Date.now() + 31 * 60_000) })).stale).toBe(true);
  });

  it("zero items while products exist is an error and deactivates nothing", async () => {
    const empty: AcriumClient = { ...createFakeAcrium(), listProducts: async () => ({ items: [], nextCursor: null, skipped: [] }) };
    const r = await sync.syncProducts(empty);
    expect(r.ok).toBe(false);
    expect((await rows("select count(*)::int n from products where active"))[0].n).toBe(41);
  });

  it("a vanished sku becomes inactive, and comes back when it returns", async () => {
    const base = createFakeAcrium();
    const without: AcriumClient = {
      ...base,
      listProducts: async (o) => {
        const r = await base.listProducts({ ...o, limit: 500 });
        return { ...r, items: r.items.filter((p) => p.sku !== "CL-MC-CONE-300") };
      },
    };
    const r = await sync.syncProducts(without);
    expect(r).toMatchObject({ ok: true, deactivated: 1, itemsSeen: 40 });
    expect((await rows("select active from products where sku = 'CL-MC-CONE-300'"))[0].active).toBe(false);
    expect((await sync.syncProducts(base)).ok).toBe(true);
    expect((await rows("select active from products where sku = 'CL-MC-CONE-300'"))[0].active).toBe(true);
    const s = await sync.getSyncStatus();
    expect(s).toMatchObject({ lastError: null, failingSince: null, stale: false });
  });

  it("slug collisions get a suffix", async () => {
    const base = createFakeAcrium();
    const extra: AcriumClient = {
      ...base,
      listProducts: async (o) => {
        const r = await base.listProducts({ ...o, limit: 500 });
        const p = r.items[0];
        return { ...r, items: [...r.items, { ...p, sku: "cl.mc.cone.300" }] };
      },
    };
    expect((await sync.syncProducts(extra)).ok).toBe(true);
    expect((await rows("select slug from products where sku = 'cl.mc.cone.300'"))[0].slug).toBe("cl-mc-cone-300-2");
  });
});
