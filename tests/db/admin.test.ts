// RLS behaviour the admin area and account pages rely on, against a fresh database.
import type { Pool, PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./helpers";

let db: TestDb;
let pool: Pool;
const ids = {} as Record<"admin" | "ownerA" | "memberA" | "ownerB" | "newbie" | "other", string>;
let wsA: string;
let wsB: string;

async function as<T>(userId: string, fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: userId, role: "authenticated" })]);
    await c.query("set local role authenticated");
    const r = await fn(c);
    await c.query("commit");
    return r;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

async function user(email: string): Promise<string> {
  const r = await pool.query("insert into auth.users (email) values ($1) returning id", [email]);
  return r.rows[0].id;
}

beforeAll(async () => {
  db = await createTestDb("admin");
  pool = db.pool;
  for (const k of ["admin", "ownerA", "memberA", "ownerB", "newbie", "other"] as (keyof typeof ids)[]) ids[k] = await user(`${k}@test.test`);
  await pool.query("update public.profiles set is_admin = true where id = $1", [ids.admin]);
  wsA = (await pool.query("insert into public.workspaces (name, owner_id) values ('A', $1) returning id", [ids.ownerA])).rows[0].id;
  wsB = (await pool.query("insert into public.workspaces (name, owner_id) values ('B', $1) returning id", [ids.ownerB])).rows[0].id;
  await pool.query(
    `insert into public.workspace_members (workspace_id, user_id, role, accepted_at) values
       ($1, $3, 'owner', now()), ($1, $4, 'member', now()), ($2, $5, 'owner', now())`,
    [wsA, wsB, ids.ownerA, ids.memberA, ids.ownerB],
  );
  await pool.query("insert into public.products (sku, name, slug, category, price_cents) values ('P1', 'Part 1', 'p1', 'Part: Liners', 1000)");
  await pool.query("insert into public.sku_aliases (workspace_id, sku, alias_sku) values ($1, 'P1', 'A-1'), ($2, 'P1', 'B-1')", [wsA, wsB]);
  for (const [ws, buyer] of [[wsA, ids.ownerA], [wsB, ids.ownerB]]) {
    await pool.query(
      `insert into public.orders (workspace_id, buyer_id, buyer_email, list_subtotal_cents, parts_cents, total_cents)
       values ($1, $2, 'x@test.test', 100, 100, 100)`,
      [ws, buyer],
    );
  }
});

afterAll(async () => {
  await db?.drop();
});

describe("admin-only writes", () => {
  it("rejects a non-admin inserting a discount group, alias or tax rate", async () => {
    await expect(as(ids.ownerA, (c) => c.query("insert into public.discount_groups (name) values ('x')"))).rejects.toThrow(/row-level security/);
    await expect(as(ids.ownerA, (c) => c.query("insert into public.sku_aliases (workspace_id, sku, alias_sku) values ($1, 'P1', 'ZZ')", [wsA]))).rejects.toThrow(/row-level security/);
    await expect(as(ids.ownerA, (c) => c.query("insert into public.tax_rates (region, rate_bps) values ('US-TX', 825)"))).rejects.toThrow(/row-level security/);
  });

  it("lets an admin do all three, including the upserts the admin pages use", async () => {
    await as(ids.admin, async (c) => {
      await c.query("insert into public.discount_groups (name) values ('G')");
      await c.query(
        `insert into public.sku_aliases (workspace_id, sku, alias_sku, alias_name) values ($1, 'P1', 'A-2', 'n')
         on conflict (workspace_id, sku) do update set alias_sku = excluded.alias_sku, alias_name = excluded.alias_name`,
        [wsA],
      );
      for (const bps of [825, 900]) {
        await c.query(
          "insert into public.tax_rates (region, rate_bps) values ('US-TX', $1) on conflict (region) do update set rate_bps = excluded.rate_bps",
          [bps],
        );
      }
      for (const bps of [500, 600]) {
        await c.query("insert into public.tax_rates (region, rate_bps) values (null, $1) on conflict (region) do update set rate_bps = excluded.rate_bps", [bps]);
      }
      await c.query(
        "insert into public.freight_rules (category, type, amount_cents) values (null, 'per_order', 100) on conflict (category) do update set amount_cents = excluded.amount_cents",
      );
      await c.query(
        `insert into public.settings (key, value) values ('free_freight_threshold_cents', $1::jsonb)
         on conflict (key) do update set value = excluded.value`,
        [JSON.stringify(null)],
      );
    });
    const a = await pool.query("select alias_sku from public.sku_aliases where workspace_id = $1", [wsA]);
    expect(a.rows[0].alias_sku).toBe("A-2");
    expect((await pool.query("select rate_bps from public.tax_rates order by region nulls first")).rows.map((r) => r.rate_bps)).toEqual([600, 900]);
  });

  it("lets an admin set a product photo but not a non-admin", async () => {
    await as(ids.admin, (c) => c.query("update public.products set photo_override_url = '/x.jpg' where sku = 'P1'"));
    await as(ids.ownerA, (c) => c.query("update public.products set photo_override_url = '/evil.jpg' where sku = 'P1'"));
    expect((await pool.query("select photo_override_url from public.products where sku = 'P1'")).rows[0].photo_override_url).toBe("/x.jpg");
  });

  it("does not let a user make themselves admin", async () => {
    await expect(as(ids.ownerA, (c) => c.query("update public.profiles set is_admin = true where id = $1", [ids.ownerA]))).rejects.toThrow(/only admins/);
  });
});

describe("workspace isolation", () => {
  it("a member of A cannot see B's aliases or orders", async () => {
    const r = await as(ids.memberA, async (c) => ({
      aliases: (await c.query("select workspace_id from public.sku_aliases")).rows,
      orders: (await c.query("select workspace_id from public.orders")).rows,
    }));
    expect(r.aliases.every((x) => x.workspace_id === wsA)).toBe(true);
    expect(r.aliases.length).toBeGreaterThan(0);
    expect(r.orders.map((x) => x.workspace_id)).toEqual([wsA]);
  });
});

describe("invites", () => {
  it("owner can invite; plain member cannot", async () => {
    await as(ids.ownerA, (c) =>
      c.query("insert into public.workspace_members (workspace_id, invited_email, role, invite_token, invited_by) values ($1, 'newbie@test.test', 'member', 'tok-newbie-1234', $2)", [wsA, ids.ownerA]),
    );
    await expect(
      as(ids.memberA, (c) =>
        c.query("insert into public.workspace_members (workspace_id, invited_email, role, invite_token, invited_by) values ($1, 'z@test.test', 'member', 'tok-z-12345', $2)", [wsA, ids.memberA]),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("owner of another workspace cannot invite into A", async () => {
    await expect(
      as(ids.ownerB, (c) =>
        c.query("insert into public.workspace_members (workspace_id, invited_email, role, invite_token, invited_by) values ($1, 'q@test.test', 'member', 'tok-q-123456', $2)", [wsA, ids.ownerB]),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("accept_invite fails on email mismatch and succeeds for the invited user", async () => {
    await expect(as(ids.other, (c) => c.query("select public.accept_invite('tok-newbie-1234')"))).rejects.toThrow(/invite_email_mismatch/);
    await expect(as(ids.other, (c) => c.query("select public.accept_invite('nope')"))).rejects.toThrow(/invite_not_found/);
    await as(ids.newbie, (c) => c.query("select public.accept_invite('tok-newbie-1234')"));
    const r = await pool.query("select workspace_id, accepted_at from public.workspace_members where user_id = $1", [ids.newbie]);
    expect(r.rows[0].workspace_id).toBe(wsA);
    expect(r.rows[0].accepted_at).not.toBeNull();
  });

  it("create_my_workspace works once per user", async () => {
    await as(ids.other, (c) => c.query("select public.create_my_workspace('Other Co')"));
    await expect(as(ids.other, (c) => c.query("select public.create_my_workspace('Again')"))).rejects.toThrow(/already_in_workspace/);
  });
});
