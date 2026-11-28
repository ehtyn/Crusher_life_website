-- Crusher Life: initial schema, helpers and row level security.
-- Forward-only. Money is integer cents (USD). Percentages are basis points (1% = 100).

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index profiles_email_lower on public.profiles (lower(email));

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  owner_id uuid references public.profiles(id) on delete set null,
  tax_exempt boolean not null default false,
  default_region text,               -- e.g. 'US-TX'; preselected at checkout
  created_at timestamptz not null default now()
);

create table public.workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  invited_email text,
  role text not null default 'member' check (role in ('owner', 'member')),
  invite_token text unique,
  invited_by uuid references public.profiles(id) on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  check (user_id is not null or invited_email is not null)
);
-- A user belongs to at most one workspace.
create unique index workspace_members_one_per_user on public.workspace_members (user_id) where user_id is not null;
create unique index workspace_members_invite_once on public.workspace_members (workspace_id, lower(invited_email)) where invited_email is not null;
create index workspace_members_ws on public.workspace_members (workspace_id);

create table public.discount_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.discount_rules (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.discount_groups(id) on delete cascade,
  target_category text,              -- null = all items; else exact products.category
  type text not null check (type in ('percent', 'amount_per_unit')),
  value integer not null check (value >= 0),  -- percent: basis points; amount_per_unit: cents
  created_at timestamptz not null default now(),
  check (type <> 'percent' or value <= 10000)
);
create index discount_rules_group on public.discount_rules (group_id);

create table public.discount_group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.discount_groups(id) on delete cascade,
  workspace_id uuid references public.workspaces(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  check ((workspace_id is null) <> (user_id is null)),
  unique (group_id, workspace_id),
  unique (group_id, user_id)
);

create table public.products (
  sku text primary key,
  acrium_sku_id text,
  name text not null,
  description text,
  price_cents integer not null default 0 check (price_cents >= 0),
  currency text not null default 'USD',
  quantity integer not null default 0,
  unit text,
  category text,
  kind text not null default 'other' check (kind in ('machine', 'part', 'other')),
  slug text not null unique,
  image_paths text[] not null default '{}',      -- Acrium private bucket paths
  image_urls text[] not null default '{}',       -- copies in our storage (public URLs)
  photo_override_url text,                       -- admin-uploaded fallback photo
  location jsonb,
  low_stock_threshold integer,
  acrium_updated_at timestamptz,
  active boolean not null default true,          -- false when it disappears from Acrium
  synced_at timestamptz not null default now()
);
create index products_kind on public.products (kind) where active;
create index products_category on public.products (category) where active;

create table public.sku_aliases (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  sku text not null references public.products(sku) on update cascade,
  alias_sku text not null check (length(trim(alias_sku)) > 0),
  alias_name text,
  created_at timestamptz not null default now(),
  unique (workspace_id, sku),
  unique (workspace_id, alias_sku)
);

create table public.tax_rates (
  id uuid primary key default gen_random_uuid(),
  region text,                       -- null = default; else 'US-TX', 'CA-ON', ...
  label text,
  rate_bps integer not null check (rate_bps between 0 and 10000),
  created_at timestamptz not null default now(),
  unique nulls not distinct (region)
);

create table public.freight_rules (
  id uuid primary key default gen_random_uuid(),
  category text,                     -- null = all items
  type text not null check (type in ('per_order', 'per_unit', 'quoted')),
  amount_cents integer not null default 0 check (amount_cents >= 0),
  created_at timestamptz not null default now(),
  unique nulls not distinct (category)
);

create table public.settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity (start with 1001) unique,
  workspace_id uuid references public.workspaces(id) on delete set null,
  buyer_id uuid not null references public.profiles(id),
  buyer_email text not null,
  status text not null default 'pending_payment' check (status in (
    'pending_payment', 'confirmed', 'pending_fulfilment', 'refunded', 'cancelled'
  )),
  currency text not null default 'USD',
  list_subtotal_cents integer not null,
  discount_cents integer not null default 0,
  parts_cents integer not null,
  freight_cents integer not null default 0,
  freight_quote_required boolean not null default false,
  tax_region text,
  tax_rate_bps integer not null default 0,
  tax_cents integer not null default 0,
  total_cents integer not null,
  customer_order_number text,
  customer_note text,
  stripe_checkout_session_id text unique,
  stripe_payment_intent_id text,
  stripe_refund_id text,
  acrium_order_id text,
  acrium_error text,
  out_of_stock jsonb,                -- [{sku, requested, available}] when refunded for stock
  fulfilment_attempts integer not null default 0,
  next_attempt_at timestamptz,
  needs_attention boolean not null default false,
  attention_reason text,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (total_cents >= 0 and parts_cents >= 0 and tax_cents >= 0 and freight_cents >= 0)
);
create index orders_workspace on public.orders (workspace_id, created_at desc);
create index orders_buyer on public.orders (buyer_id, created_at desc);
create index orders_attention on public.orders (needs_attention) where needs_attention;

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  sku text not null,
  name text not null,
  category text,
  alias_sku text,
  alias_name text,
  quantity integer not null check (quantity > 0),
  list_unit_cents integer not null check (list_unit_cents >= 0),
  discount_unit_cents integer not null default 0 check (discount_unit_cents >= 0),
  unit_cents integer not null check (unit_cents >= 0),
  line_cents integer not null check (line_cents >= 0),
  discount_rule_id uuid references public.discount_rules(id) on delete set null,
  freight_type text check (freight_type in ('per_order', 'per_unit', 'quoted'))
);
create index order_items_order on public.order_items (order_id);

create table public.payment_events (
  id text primary key,               -- provider event id; makes webhooks idempotent
  type text not null,
  order_id uuid references public.orders(id) on delete set null,
  received_at timestamptz not null default now(),
  processed_at timestamptz
);

create table public.inquiries (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('machine_sale', 'machine_repair', 'engineering')),
  product_sku text,
  user_id uuid references public.profiles(id) on delete set null,
  name text not null,
  email text not null,
  company text,
  message text not null,
  file_paths text[] not null default '{}',
  status text not null default 'new' check (status in ('new', 'in_progress', 'closed')),
  acrium_lead_id text,
  created_at timestamptz not null default now()
);

create table public.sync_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  ok boolean,
  items_seen integer not null default 0,
  error text
);
create index sync_runs_started on public.sync_runs (started_at desc);

-- ---------------------------------------------------------------------------
-- Helper functions (security definer so policies do not recurse)
-- ---------------------------------------------------------------------------

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false)
$$;

create or replace function public.my_workspace_id() returns uuid
language sql stable security definer set search_path = public as $$
  select m.workspace_id from public.workspace_members m
  where m.user_id = auth.uid() and m.accepted_at is not null
  limit 1
$$;

create or replace function public.is_workspace_member(ws uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select ws is not null and exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = auth.uid() and m.accepted_at is not null
  )
$$;

create or replace function public.is_workspace_owner(ws uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select ws is not null and exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = auth.uid() and m.role = 'owner' and m.accepted_at is not null
  )
$$;

-- Discount rules that apply to the calling user: via their user id or their workspace.
create or replace function public.my_discount_rules()
returns table (rule_id uuid, group_id uuid, target_category text, type text, value integer)
language sql stable security definer set search_path = public as $$
  select r.id, r.group_id, r.target_category, r.type, r.value
  from public.discount_rules r
  join public.discount_groups g on g.id = r.group_id and g.active
  where exists (
    select 1 from public.discount_group_members gm
    where gm.group_id = g.id
      and (gm.user_id = auth.uid() or (gm.workspace_id is not null and gm.workspace_id = public.my_workspace_id()))
  )
$$;

-- Accept a workspace invite for the signed-in user. Email must match the invite.
create or replace function public.accept_invite(p_token text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_member public.workspace_members;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = '28000';
  end if;
  select email into v_email from public.profiles where id = v_uid;
  select * into v_member from public.workspace_members
    where invite_token = p_token and accepted_at is null for update;
  if not found then
    raise exception 'invite_not_found' using errcode = 'P0002';
  end if;
  if lower(v_member.invited_email) <> lower(v_email) then
    raise exception 'invite_email_mismatch' using errcode = '42501';
  end if;
  if exists (select 1 from public.workspace_members where user_id = v_uid) then
    raise exception 'already_in_workspace' using errcode = '23505';
  end if;
  update public.workspace_members
    set user_id = v_uid, accepted_at = now(), invite_token = null
    where id = v_member.id;
  return v_member.workspace_id;
end
$$;

-- New auth user -> profile row.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, coalesce(new.email, ''), nullif(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end
$$;

create trigger orders_touch before update on public.orders
  for each row execute function public.touch_updated_at();

-- Profiles: a user may not grant themselves admin.
create or replace function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.is_admin is distinct from old.is_admin and auth.uid() is not null and not public.is_admin() then
    raise exception 'only admins can change is_admin' using errcode = '42501';
  end if;
  return new;
end
$$;

create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profile_update();

-- ---------------------------------------------------------------------------
-- Grants. RLS below decides which rows; these decide which verbs reach RLS.
-- ---------------------------------------------------------------------------

grant usage on schema public to anon, authenticated, service_role;
grant select on public.products, public.tax_rates, public.freight_rules, public.settings to anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant execute on function public.is_admin(), public.my_workspace_id(), public.is_workspace_member(uuid),
  public.is_workspace_owner(uuid), public.my_discount_rules(), public.accept_invite(text) to authenticated;
revoke execute on function public.accept_invite(text) from anon, public;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.discount_groups enable row level security;
alter table public.discount_rules enable row level security;
alter table public.discount_group_members enable row level security;
alter table public.products enable row level security;
alter table public.sku_aliases enable row level security;
alter table public.tax_rates enable row level security;
alter table public.freight_rules enable row level security;
alter table public.settings enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payment_events enable row level security;
alter table public.inquiries enable row level security;
alter table public.sync_runs enable row level security;

-- profiles: self, workspace colleagues, admins.
create policy profiles_select on public.profiles for select to authenticated using (
  id = auth.uid()
  or public.is_admin()
  or exists (
    select 1 from public.workspace_members m
    where m.user_id = profiles.id and public.is_workspace_member(m.workspace_id)
  )
);
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_admin()) with check (id = auth.uid() or public.is_admin());

-- workspaces: members read; owner renames; admins everything.
create policy workspaces_select on public.workspaces for select to authenticated
  using (public.is_workspace_member(id) or public.is_admin());
create policy workspaces_update on public.workspaces for update to authenticated
  using (public.is_workspace_owner(id) or public.is_admin())
  with check (public.is_workspace_owner(id) or public.is_admin());
create policy workspaces_admin_insert on public.workspaces for insert to authenticated with check (public.is_admin());
create policy workspaces_admin_delete on public.workspaces for delete to authenticated using (public.is_admin());

-- workspace_members: members read their workspace; owners invite/remove members; admins all.
create policy members_select on public.workspace_members for select to authenticated
  using (public.is_workspace_member(workspace_id) or public.is_admin());
create policy members_owner_insert on public.workspace_members for insert to authenticated
  with check (
    public.is_admin()
    or (public.is_workspace_owner(workspace_id) and role = 'member' and user_id is null and accepted_at is null)
  );
create policy members_owner_delete on public.workspace_members for delete to authenticated
  using (public.is_admin() or (public.is_workspace_owner(workspace_id) and role = 'member'));
create policy members_admin_update on public.workspace_members for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- discounts: admins only (customers get their rules through my_discount_rules()).
create policy discount_groups_admin on public.discount_groups for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy discount_rules_admin on public.discount_rules for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy discount_group_members_admin on public.discount_group_members for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- products: public read of active items; admins may edit (photo override). Sync runs as owner.
create policy products_read on public.products for select to anon, authenticated
  using (active or public.is_admin());
create policy products_admin_update on public.products for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- aliases: workspace members read their own; only admins write.
create policy aliases_select on public.sku_aliases for select to authenticated
  using (public.is_workspace_member(workspace_id) or public.is_admin());
create policy aliases_admin_write on public.sku_aliases for insert to authenticated with check (public.is_admin());
create policy aliases_admin_update on public.sku_aliases for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy aliases_admin_delete on public.sku_aliases for delete to authenticated using (public.is_admin());

-- tax, freight, settings: public read, admin write.
create policy tax_read on public.tax_rates for select to anon, authenticated using (true);
create policy tax_admin on public.tax_rates for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy freight_read on public.freight_rules for select to anon, authenticated using (true);
create policy freight_admin on public.freight_rules for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy settings_read on public.settings for select to anon, authenticated using (true);
create policy settings_admin on public.settings for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- orders: buyer, their workspace, admins read. Only the server (table owner) inserts,
-- so prices are always computed server-side. Admins may update status/flags.
create policy orders_select on public.orders for select to authenticated
  using (buyer_id = auth.uid() or public.is_workspace_member(workspace_id) or public.is_admin());
create policy orders_admin_update on public.orders for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy order_items_select on public.order_items for select to authenticated
  using (exists (
    select 1 from public.orders o where o.id = order_items.order_id
      and (o.buyer_id = auth.uid() or public.is_workspace_member(o.workspace_id) or public.is_admin())
  ));

-- payment events, sync runs: admins read; server writes.
create policy payment_events_admin on public.payment_events for select to authenticated using (public.is_admin());
create policy sync_runs_admin on public.sync_runs for select to authenticated using (public.is_admin());

-- inquiries: admins read/update; the server inserts after validating the form.
create policy inquiries_admin_select on public.inquiries for select to authenticated using (public.is_admin());
create policy inquiries_admin_update on public.inquiries for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Defaults
insert into public.settings (key, value) values ('free_freight_threshold_cents', 'null'::jsonb)
  on conflict (key) do nothing;
