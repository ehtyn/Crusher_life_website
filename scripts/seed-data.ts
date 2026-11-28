// Demo/test fixtures. Used by `npm run db:seed`, the DB tests and the Playwright smoke run.
// All accounts use SEED_PASSWORD. Never run against production (db:seed refuses non-local hosts).
import type { PoolClient } from "pg";
import { createLocalUser } from "../src/lib/auth/local";

export const SEED_PASSWORD = "crusher-demo-2026";

export const SEED = {
  workspaces: {
    granite: { id: "11111111-1111-4111-8111-111111111111", name: "Granite Ridge Quarry", region: "US-TX", taxExempt: false },
    northline: { id: "22222222-2222-4222-8222-222222222222", name: "Northline Aggregates", region: "CA-ON", taxExempt: false },
    basalt: { id: "33333333-3333-4333-8333-333333333333", name: "Basalt Works", region: "US-CO", taxExempt: true },
  },
  users: {
    admin: { email: "admin@crusherlife.test", fullName: "Crusher Life Admin" },
    graniteOwner: { email: "owner@graniteridge.test", fullName: "Dana Reyes" },
    graniteBuyer: { email: "buyer@graniteridge.test", fullName: "Sam Okafor" },
    northlineOwner: { email: "owner@northline.test", fullName: "Lee Tremblay" },
    basaltOwner: { email: "owner@basaltworks.test", fullName: "Ari Novak" },
    solo: { email: "solo@contractor.test", fullName: "Jo Park" },
  },
  groups: {
    quarryPartners: "44444444-4444-4444-8444-444444444444",
    contractor: "55555555-5555-4555-8555-555555555555",
  },
  invite: { email: "new@graniteridge.test", token: "seed-invite-granite-ridge" },
  aliases: [
    { ws: "granite", sku: "CL-LNR-MTL-300", aliasSku: "GRQ-44817", aliasName: "Plant 2 cone mantle" },
    { ws: "granite", sku: "CL-IDL-TR-36", aliasSku: "GRQ-20931", aliasName: "Main belt troughing idler" },
    { ws: "granite", sku: "CL-SCM-PU-34", aliasSku: "GRQ-30112", aliasName: null },
  ],
} as const;

export type SeedIds = { users: Record<keyof typeof SEED.users, string> };

/** Inserts fixtures. Expects an empty, migrated database with products already synced. */
export async function seedFixtures(db: PoolClient): Promise<SeedIds> {
  const users = {} as Record<keyof typeof SEED.users, string>;
  for (const [key, u] of Object.entries(SEED.users) as [keyof typeof SEED.users, { email: string; fullName: string }][]) {
    users[key] = await createLocalUser(db, { email: u.email, password: SEED_PASSWORD, fullName: u.fullName });
  }
  await db.query("update public.profiles set is_admin = true where id = $1", [users.admin]);

  const W = SEED.workspaces;
  const owners: Record<keyof typeof W, string> = {
    granite: users.graniteOwner,
    northline: users.northlineOwner,
    basalt: users.basaltOwner,
  };
  for (const [key, w] of Object.entries(W) as [keyof typeof W, (typeof W)[keyof typeof W]][]) {
    await db.query(
      "insert into public.workspaces (id, name, owner_id, default_region, tax_exempt) values ($1, $2, $3, $4, $5)",
      [w.id, w.name, owners[key], w.region, w.taxExempt],
    );
    await db.query(
      "insert into public.workspace_members (workspace_id, user_id, role, accepted_at) values ($1, $2, 'owner', now())",
      [w.id, owners[key]],
    );
  }
  await db.query(
    "insert into public.workspace_members (workspace_id, user_id, role, accepted_at) values ($1, $2, 'member', now())",
    [W.granite.id, users.graniteBuyer],
  );
  await db.query(
    "insert into public.workspace_members (workspace_id, invited_email, role, invite_token, invited_by) values ($1, $2, 'member', $3, $4)",
    [W.granite.id, SEED.invite.email, SEED.invite.token, users.graniteOwner],
  );

  // Discounts: best single rule per line wins.
  const G = SEED.groups;
  await db.query("insert into public.discount_groups (id, name) values ($1, 'Quarry partners'), ($2, 'Contractor')", [
    G.quarryPartners,
    G.contractor,
  ]);
  await db.query(
    `insert into public.discount_rules (group_id, target_category, type, value) values
       ($1, 'Part: Liners', 'percent', 1000),
       ($1, 'Part: Idlers & Rollers', 'amount_per_unit', 1500),
       ($1, null, 'percent', 300),
       ($2, null, 'percent', 500)`,
    [G.quarryPartners, G.contractor],
  );
  await db.query("insert into public.discount_group_members (group_id, workspace_id) values ($1, $2)", [
    G.quarryPartners,
    W.granite.id,
  ]);
  await db.query("insert into public.discount_group_members (group_id, user_id) values ($1, $2)", [G.contractor, users.solo]);

  for (const a of SEED.aliases) {
    await db.query("insert into public.sku_aliases (workspace_id, sku, alias_sku, alias_name) values ($1, $2, $3, $4)", [
      W[a.ws].id,
      a.sku,
      a.aliasSku,
      a.aliasName,
    ]);
  }

  // Tax: default + per region.
  await db.query(
    `insert into public.tax_rates (region, label, rate_bps) values
       (null, 'Default', 600), ('US-TX', 'Texas', 825), ('CA-ON', 'Ontario HST', 1300)`,
  );
  // Freight: all items flat per order; liners per unit; belts quoted; screen media own flat rate.
  await db.query(
    `insert into public.freight_rules (category, type, amount_cents) values
       (null, 'per_order', 4500),
       ('Part: Liners', 'per_unit', 8500),
       ('Part: Conveyor Belts', 'quoted', 0),
       ('Part: Screen Media', 'per_order', 2500)`,
  );
  await db.query(
    "insert into public.settings (key, value) values ('free_freight_threshold_cents', '500000') on conflict (key) do update set value = excluded.value",
  );
  return { users };
}
