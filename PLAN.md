# Crusher Life website: build plan

"7-Eleven for crusher parts." Public storefront for a company that sells crusher parts,
sells and repairs whole machines, and does custom-engineered fixes.

## 1. Decisions already made

| Topic | Decision |
|---|---|
| Hosting | Vercel |
| Database and auth | Supabase (not on a personal account; org to be confirmed) |
| Inventory source | Acrium public API, read-only |
| Customer workspaces, members, discounts, SKU aliases | Stored in this site's database, not in Acrium |
| Checkout | Parts only. Equipment and custom engineering are inquiry forms |
| Rentals | Out of scope |
| Prices | Public, read from Acrium inventory |
| Discounts | Dollar amount or percentage, admin's choice per group |
| Order reference | Buyer can attach their own company order/PO number and a note to any order |
| Brand | Name "Crusher Life". Placeholder logo. No phone or email yet |
| Colours | Carbon, ice grey, cobalt/oil blue |
| 3D | Modelled and rendered in Blender |

## 2. Stack

- Next.js (App Router, TypeScript), Tailwind, deployed on Vercel.
- Supabase: Postgres, Auth (email + password, magic link), Row Level Security.
- Stripe Checkout for parts payment.
- Blender (headless `bpy`, Python) for models and renders.

## 3. What the Acrium API allows (checked against acriumautomated.com/docs/api)

- One route: `POST https://acriumautomated.com/api/v1/` with `api_id`, `api_key`,
  `request_type`, `requested_data` in the JSON body.
- Read-only inventory. Columns: `sku`, `name`, `description`, `quantity`, `unit`,
  `price`, `cost`, `category`, `location`, `images`, timestamps.
- 10 requests per minute. No pagination, no webhooks, no orders, no writes.

Consequences for the design:

1. **The site never calls Acrium on a page view.** A scheduled job pulls the full
   inventory every few minutes into a Supabase `products` table; pages read from that.
2. **The site cannot decrement Acrium stock after a sale.** Orders are recorded in
   Supabase and stock is reserved locally until the next sync. Someone (or an Acrium
   feature) has to adjust stock in Acrium. Open question 1.
3. **`cost` is never requested.** The key stays server-side only.
4. Which product page a part belongs on (equipment vs part) is driven by `category`,
   which is free text. Acrium has no type field, so this needs a naming convention
   (for example `Machine: Cone crusher` / `Part: Screen panel`). Open question 3.
5. **Product photos cannot come from the API.** `images` returns paths inside Acrium's
   private media bucket, not public URLs, and the API has no way to download them.
   Photos must be uploaded to the site separately (admin upload into Supabase Storage)
   until Acrium exposes them. Blender renders cover category-level imagery meanwhile.
6. The rate limit is per client IP and returns HTTP 429. The sync job backs off on 429
   and keeps serving the last good copy.
7. No currency field; USD assumed. `price` arrives as a number but is parsed defensively.

Confirmed by the Acrium Atlas session from the server code: no write route, no
webhooks, polling only.

## 4. Data model (Supabase)

- `profiles`: one per auth user; `is_admin` flag.
- `workspaces`: customer company; `owner_id` is the master account.
- `workspace_members`: user or invited email, role (owner, member).
- `discount_groups`: name, type (`percent` or `amount`), value, active.
- `discount_group_members`: links a group to a workspace **or** a single user.
- `products`: synced mirror of Acrium inventory (sku, name, description, price,
  quantity, category, images, kind = equipment or part, synced_at).
- `sku_aliases`: workspace_id, sku, alias_sku, optional alias_name. A workspace sees
  its alias in listings, search, cart, and order paperwork.
- `orders`, `order_items`: workspace, buyer, Stripe ids, list price, discount applied,
  `customer_order_number`, `customer_note`, status.
- `inquiries`: type (equipment sale, repair, custom engineering), contact, message,
  attachments, status.

Rules enforced in the database, not just the UI: members read only their own
workspace's aliases and orders; only admins write discount groups and aliases; price
and discount are recomputed server-side at checkout, never trusted from the browser.

## 5. Pages

Public
- `/` Homepage: hero with Blender render, three paths (Equipment, Parts, Engineering),
  in-stock strip, how it works.
- `/equipment` and `/equipment/[slug]`: whole machines. Buy or repair, via inquiry.
- `/parts` and `/parts/[sku]`: catalogue with search, category filter, stock, price,
  add to cart.
- `/engineering`: custom solutions. "Send us the sample" intake form.
- `/cart`, `/checkout` (Stripe), `/order/[id]` confirmation.

Signed-in customer
- `/sign-in`, `/sign-up`, invite acceptance.
- `/account`: workspace, members (owner can invite or remove emails), orders with
  their order numbers.

Admin (`/admin`, admin flag required)
- Users and workspaces list.
- Discount groups: create, set percent or dollar, add or remove workspaces and users.
- SKU aliases: per workspace, add, edit, bulk CSV import.
- Orders and inquiries inbox.

## 6. Homepage copy (first pass)

- Headline: **Down is expensive. We're open.**
- Sub: Crusher parts in stock and priced in the open. Order tonight, run tomorrow.
- Paths: **Machines**: buy it or get it fixed. **Parts**: belts, screens, liners,
  rollers, on the shelf. **Engineering**: send us what keeps breaking.
- Alternates: "The parts counter that never closes." / "In stock beats on order."

## 7. 3D assets (Blender)

Models: cone crusher, jaw crusher, vibrating screen deck, conveyor section with belt
and idlers, mantle and concave liner set, single idler roller, screen panel.

Look: carbon and brushed-steel materials, cobalt accent on moving parts, one hard key
spotlight 45 degrees above and in front, falling off to black, faint ice-grey rim light.

Outputs per model:
- Hero still (WebP/AVIF, transparent and on-black) and a short turntable loop (WebM/MP4).
  These are what the homepage ships: instant on a phone in a quarry.
- A compressed `.glb` for an optional interactive viewer on product pages, loaded only
  on demand. Showing a `.glb` in a browser needs a small WebGL viewer; that is a
  viewer, not hand-built Three.js geometry.

Each model is a Python script in `assets/blender/`, so renders are reproducible.

## 8. Team

Subagent depth of 3 is enough (orchestrator, lead, worker is 2 levels). No setting
change needed.

| Team | Lead (Opus) | Workers |
|---|---|---|
| A. 3D and art | Art director: owns the lighting rig, materials, review of every render | Opus modellers, one per machine or part family |
| B. Platform and data | Architect: owns schema, security rules, API contracts | Sonnet: Acrium sync, auth, RLS, pricing and discount engine, Stripe. Haiku: migrations, types, seed data |
| C. Storefront | Design lead: owns design tokens, layout, copy | Haiku: page and component boilerplate. Sonnet: wiring pages to data, cart, alias-aware search |
| D. Admin and accounts | Shares lead B | Haiku: tables and forms. Sonnet: discount assignment, alias management, invites |
| QA | Sonnet reviewer, fresh context | Playwright smoke tests, security review of RLS and checkout |

The orchestrating session only sequences phases, resolves conflicts between teams and
reports to you.

## 9. Phases

0. **Foundations**: repo scaffold, design tokens, placeholder logo, schema, shared
   types and contracts. Everything else depends on this, so it is done first and alone.
1. **Parallel build**: Team A models and renders; Team B sync, auth, pricing; Team C
   pages against seed data; Team D admin screens.
2. **Wire-up**: real data into pages, renders into hero, cart to Stripe, discounts and
   aliases end to end.
3. **Verify**: tests, security review, mobile performance pass, Vercel preview.

Buildable now with seed data and mocks: all of it. Needed before it is real: items in
section 10.

## 10. Open questions and blockers

1. **Stock after a sale.** Confirmed: no key-authenticated write path exists. Options:
   (a) Acrium adds an order/stock-adjust endpoint (a product decision for Ethyn),
   (b) the site queues orders and a person or an AI on the Acrium MCP adjusts stock,
   (c) checkout runs through Shopify, whose orders Acrium already syncs.
   Default until decided: (b), with stock reserved locally between syncs.
2. **Supabase org.** The only org visible is "Acrium Labs". Is that the right home, or
   does Crusher Life get its own? Nothing will be created until you say which.
3. **Equipment vs parts split.** Which Acrium field marks a whole machine?
4. **Acrium workspace and API key** for Crusher Life do not exist yet. Build uses seed
   data until they do.
5. **Stripe account**: whose, and are taxes and shipping charged at checkout or
   invoiced after?
6. **Who can sign up**: open signup assumed; admin assigns discounts afterwards.
7. **Discount stacking**: assumed one group applies per order, best for the customer
   if a user and their workspace are both in groups. Dollar discounts assumed per unit,
   not per order. Confirm.
8. **Logo, contact details, domain.**
9. **Product photos**: who supplies them, given the API cannot (section 3, item 5)?
