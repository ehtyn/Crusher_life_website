// Parts catalogue pagination against a real database: SQL paging, counts, alias search.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SessionUser } from "@/lib/types";
import { createTestDb, useTestDb, type TestDb } from "./helpers";

let db: TestDb;
let restore: () => Promise<void>;
let queries: typeof import("@/lib/storefront/queries");
let owner: SessionUser;
let other: SessionUser;

const PAGE = 24;
const skuOf = (r: { items: { sku: string }[] }) => r.items.map((p) => p.sku);

function sessionUser(id: string, email: string, workspaceId: string): SessionUser {
  return { id, email, fullName: null, isAdmin: false, workspaceId, workspaceName: null, workspaceRole: "owner", taxExempt: false, defaultRegion: null };
}

beforeAll(async () => {
  db = await createTestDb("parts");
  restore = useTestDb(db.url);
  queries = await import("@/lib/storefront/queries");
  const p = db.pool;
  // 60 active parts across 2 categories; names repeat so the sku tiebreaker matters.
  for (let i = 1; i <= 60; i++) {
    const sku = `P-${String(i).padStart(3, "0")}`;
    await p.query(
      "insert into public.products (sku, name, slug, category, kind, price_cents, description) values ($1, $2, $3, $4, 'part', 1000, $5)",
      [sku, i % 3 === 0 ? "Liner plate" : `Widget ${i % 7}`, sku.toLowerCase(), i % 2 ? "Part: Liners" : "Part: Idlers", i === 5 ? "special bronze bushing" : null],
    );
  }
  await p.query("insert into public.products (sku, name, slug, category, kind, price_cents) values ('M-1', 'Machine', 'm-1', 'Machine: Cone', 'machine', 5)");
  await p.query("insert into public.products (sku, name, slug, category, kind, price_cents, active) values ('P-OFF', 'Hidden', 'p-off', 'Part: Liners', 'part', 5, false)");
  const mk = async (email: string) => (await p.query("insert into auth.users (email) values ($1) returning id", [email])).rows[0].id as string;
  const [a, b] = [await mk("a@test.test"), await mk("b@test.test")];
  const wsA = (await p.query("insert into public.workspaces (name, owner_id) values ('A', $1) returning id", [a])).rows[0].id;
  const wsB = (await p.query("insert into public.workspaces (name, owner_id) values ('B', $1) returning id", [b])).rows[0].id;
  await p.query("insert into public.workspace_members (workspace_id, user_id, role, accepted_at) values ($1, $3, 'owner', now()), ($2, $4, 'owner', now())", [wsA, wsB, a, b]);
  await p.query("insert into public.sku_aliases (workspace_id, sku, alias_sku, alias_name) values ($1, 'P-042', 'ACME-9001', 'Acme jaw tooth')", [wsA]);
  owner = sessionUser(a, "a@test.test", wsA);
  other = sessionUser(b, "b@test.test", wsB);
});
afterAll(async () => {
  await restore?.();
  await db?.drop();
});

describe("listPartsPage", () => {
  it("pages are disjoint and their union is the full ordered set", async () => {
    const p1 = await queries.listPartsPage({}, 1, null);
    const p2 = await queries.listPartsPage({}, 2, null);
    const p3 = await queries.listPartsPage({}, 3, null);
    expect([p1.page, p2.page, p3.page]).toEqual([1, 2, 3]);
    expect(p1.pageCount).toBe(3);
    expect(p1.items).toHaveLength(PAGE);
    expect(p2.items).toHaveLength(PAGE);
    expect(p3.items).toHaveLength(12);
    const all = [...skuOf(p1), ...skuOf(p2), ...skuOf(p3)];
    expect(new Set(all).size).toBe(60);
    const expected = (
      await db.pool.query("select sku from public.products where active and kind = 'part' order by category nulls last, name, sku")
    ).rows.map((r) => r.sku);
    expect(all).toEqual(expected);
  });

  it("total is right without a search term, with category and with a search term", async () => {
    expect((await queries.listPartsPage({}, 1, null)).total).toBe(60);
    expect((await queries.listPartsPage({ category: "Part: Idlers" }, 1, null)).total).toBe(30);
    expect((await queries.listPartsPage({ q: "liner" }, 1, null)).total).toBe(
      (await db.pool.query("select count(*)::int n from public.products where active and kind = 'part' and (name ilike '%liner%' or category ilike '%liner%')")).rows[0].n,
    );
    const r = await queries.listPartsPage({ q: "bronze bushing" }, 1, null);
    expect(r.total).toBe(1);
    expect(skuOf(r)).toEqual(["P-005"]);
    expect((await queries.listPartsPage({ q: "no-such-thing" }, 1, null))).toMatchObject({ total: 0, items: [], page: 1, pageCount: 1 });
  });

  it("search results page like the unpaginated set, best match first", async () => {
    const r = await queries.listPartsPage({ q: "p-0" }, 1, null);
    const r2 = await queries.listPartsPage({ q: "p-0" }, 2, null);
    expect(r.total).toBe(60);
    expect(new Set([...skuOf(r), ...skuOf(r2)]).size).toBe(2 * PAGE);
    const exact = await queries.listPartsPage({ q: "P-042" }, 1, null);
    expect(skuOf(exact)[0]).toBe("P-042");
  });

  it("SQL search matches the JS matcher (filterAndRank) for the same queries", async () => {
    const everything = (await queries.listPartsPage({}, 1, owner, 1000)).items;
    for (const qs of ["liner", "p-0", "P-042", "acme", "ACME 9001", "widget 3", "bronze", "idlers", "zzz", "wid get"]) {
      const sql = await queries.listPartsPage({ q: qs }, 1, owner, 1000);
      expect(skuOf(sql), qs).toEqual(queries.filterAndRank(everything, qs).map((p) => p.sku));
    }
  });

  it("clamps out-of-range pages", async () => {
    expect((await queries.listPartsPage({}, 99, null)).page).toBe(3);
    expect((await queries.listPartsPage({}, 0, null)).page).toBe(1);
    expect((await queries.listPartsPage({ q: "zzz" }, 5, null)).page).toBe(1);
  });

  it("alias search works for the owning workspace only", async () => {
    const mine = await queries.listPartsPage({ q: "ACME-9001" }, 1, owner);
    expect(skuOf(mine)).toEqual(["P-042"]);
    expect(mine.items[0].aliasSku).toBe("ACME-9001");
    expect((await queries.listPartsPage({ q: "acme jaw" }, 1, owner)).total).toBe(1);
    expect((await queries.listPartsPage({ q: "ACME-9001" }, 1, other)).total).toBe(0);
    expect((await queries.listPartsPage({ q: "ACME-9001" }, 1, null)).total).toBe(0);
    expect((await queries.listPartsPage({ q: "P-042" }, 1, other)).total).toBe(1);
  });
});
