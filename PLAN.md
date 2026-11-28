# Crusher Life website: build plan

"7-Eleven for crusher parts." A storefront for a company that sells crusher parts,
sells and repairs whole machines, and does custom-engineered fixes.

## 1. Decisions

| Topic | Decision |
|---|---|
| Hosting | Vercel |
| Database and auth | Supabase, in Crusher Life's own org (not created yet) |
| Payments | Stripe Checkout, on a third party's Stripe account (not available yet) |
| Inventory source | Acrium public API |
| Workspaces, members, discounts, SKU aliases | Stored in this site's database, not Acrium |
| Checkout | Parts only. Machines and engineering are inquiry forms |
| Rentals | Out of scope |
| Prices | Public, read from Acrium inventory |
| Discounts | Percent, or dollars off per unit; each rule targets a type of item |
| Order reference | Buyer can attach their own order/PO number and a note to any order |
| Brand | "Crusher Life". Placeholder logo. No phone or email |
| Colours | Primary carbon black #0B0D10, secondary ice grey #DCE3EA, accent cobalt blue #1F4FD8 |
| Text | Minimal. Each page: one header and at most one paragraph |
| 3D | Modelled and rendered in Blender |

## 2. Stack

- Next.js (App Router, TypeScript), Tailwind, on Vercel.
- Supabase: Postgres, Auth, Row Level Security, Storage for product photos.
- Stripe Checkout.
- Blender (headless `bpy`, Python scripts) for models and renders.

Until the Supabase org and Stripe account exist, the build runs on a local Supabase
(migrations in the repo) and Stripe test-mode keys from environment variables. Going
live is then: apply migrations to the real project, set the real keys.

## 3. Acrium API

Live, documented at acriumautomated.com/docs/api: one route, `POST /api/v1/` with
`api_id` and `api_key` in the JSON body. Read and write.

| Call | Use on this site |
|---|---|
| `grab_products` with `updated_since`, `limit`, `cursor` | Scheduled sync into the `products` table |
| `create_order` | Called after Stripe confirms payment. Atomic stock decrement, never below 0, idempotent on `<order id>:<attempt>` (first result is stored per key, 409 included), 409 on insufficient stock |
| `cancel_order` | Refunds and failed payments; restores stock; 409 `order_not_pending` flags admin |
| `grab_image_url` | Signed URL (15 min), used once per image to copy the photo into Supabase Storage |
| `save_lead` | Machine and engineering inquiry forms also land in Acrium's leads list |

Rules the site follows:

1. Pages never call Acrium. A cron job syncs inventory every few minutes; pages read
   the local copy. On 429 the job honours `Retry-After` and keeps the last good copy.
2. The API key lives in server environment variables only. `cost` is never requested.
3. The key needs "Allow writes" ticked in the Acrium dashboard, or checkout gets 403.
4. If `create_order` returns 409 after payment, the site refunds automatically and
   tells the buyer which item ran out.
5. Machine versus part is read from `category` by convention (`Machine...` /
   `Part...`). Acrium has no type field.
6. The Acrium connector is written behind one interface with a seed-data
   implementation (default, tests) and an HTTP implementation, selected by `ACRIUM_MODE`.
7. Rate limit 60/min per api_id (429 + `Retry-After`). Writes return 403
   `write_not_allowed` until "Allow writes" is on: shown as a config error in
   `/api/health` and the admin inbox; the paid order is kept and retried.

## 4. Data model (Supabase)

- `profiles`: one per auth user; `is_admin`.
- `workspaces`: a customer company; `owner_id` is the master account.
- `workspace_members`: user or invited email; role owner or member.
- `discount_groups`: name, active.
- `discount_rules`: group, target (a category, or all items), type (`percent` or
  `amount_per_unit`), value.
- `discount_group_members`: links a group to a workspace or to a single user.
- `products`: mirror of Acrium inventory (sku, name, description, price, quantity,
  category, kind, image paths, synced_at).
- `sku_aliases`: workspace, sku, alias_sku, optional alias_name.
- `orders`, `order_items`: workspace, buyer, Stripe ids, Acrium order id, list price,
  discount applied per line, `customer_order_number`, `customer_note`, status.
- `tax_rates`: region (or default), percent. `workspaces.tax_exempt` flag.
- `freight_rules`: category (or all), type (`per_order`, `per_unit`, `quoted`),
  amount; plus a free-freight threshold setting.
- `inquiries`: type (machine sale, repair, engineering), contact, message, files, status.

Enforced in the database, not only in the UI: members see only their own workspace's
aliases and orders; only admins write discounts and aliases; prices and discounts are
recomputed on the server at checkout. A discounted unit price never drops below zero.
If a user and their workspace both qualify for a rule on an item, the better one
applies; rules do not stack.

## 5. Pages

Public
- `/` Homepage: Blender hero, one header, one paragraph, three doors (Machines,
  Parts, Engineering).
- `/machines`, `/machines/[slug]`: whole machines. Buy or repair, by inquiry.
- `/parts`, `/parts/[sku]`: catalogue, search, filter, stock, price, add to cart.
- `/engineering`: sample-intake form.
- `/cart`, checkout (Stripe), `/order/[id]`.

Customer
- `/sign-in`, `/sign-up`, invite acceptance.
- `/account`: workspace, members (owner invites or removes emails), order history.

Admin (`/admin`)
- Users and workspaces.
- Discount groups: rules by item type, percent or dollars per unit; add or remove
  workspaces and users.
- SKU aliases per workspace, with CSV import. Aliases show in listings, search, cart
  and order paperwork for that workspace only.
- Orders and inquiries.
- Product photo upload (fallback where Acrium has no image).
- Tax and freight settings:
  - Tax: a default rate plus optional rates per state or province; workspaces can be
    marked tax-exempt.
  - Freight: rules by item category, each a flat amount per order, an amount per
    unit, or "quoted after order"; optional free-freight threshold.
  - Checkout shows tax and freight as separate lines, computed on the server. An
    order containing a "quoted after order" item is paid for parts and tax, and
    flagged in the admin inbox for a freight quote.

## 6. Copy

| Place | Text |
|---|---|
| Homepage header | Never wait on a crusher part again. |
| Homepage paragraph | Crusher Life keeps crusher parts on the shelf and priced in the open: belts, screens, liners, rollers. We also sell and repair whole machines. And when something keeps failing, send it to our lab and we'll engineer the fix. |
| Homepage button | Shop parts |
| Navigation | Machines, Parts, Engineering, Sign in |
| Machines header | Buy it. Or get it fixed. |
| Parts header | On the shelf. |
| Engineering header | Send us what keeps breaking. |
| Cart field | Your order number (optional) |

Alternate homepage headers: "Your crusher's down. The part's on our shelf." /
"Turn downtime back into tonnage."

## 7. 3D assets (Blender)

Models: cone crusher, jaw crusher, vibrating screen deck, conveyor section with belt
and idlers, mantle and concave liner set, idler roller, screen panel.

Look: carbon black and brushed steel, cobalt blue on moving or wear parts, one hard
spotlight 45 degrees above and in front falling off into black, faint ice-grey rim.

Outputs per model: a hero still (AVIF/WebP), a short turntable loop (WebM/MP4), and a
compressed `.glb` kept for a possible interactive viewer later. The site ships stills
and loops only.

Homepage intro: the page opens on the dark hero (`hero-off.webp` poster), then the
lights turn on (`hero-lights-on` plays once, muted, ~2.5 s) and holds on `hero-on.webp`
while the header and paragraph fade up. Reduced motion or save-data: lit still only.
Missing video: CSS dark-to-lit reveal over the still; missing stills: CSS spotlight.
Mobile (1080x1350) variants use a `-mobile` suffix. Each model is a Python script in `assets/blender/`, so every render is
reproducible.

## 8. Team

| Team | Lead (Opus) | Workers |
|---|---|---|
| A. 3D and art | Art director: lighting rig, materials, approves every render | Opus modellers, one per machine or part family |
| B. Platform and data | Architect: schema, security rules, contracts | Sonnet: Acrium connector, sync, auth, RLS, pricing engine, Stripe. Haiku: migrations, types, seed data |
| C. Storefront | Design lead: tokens, layout, copy | Haiku: pages and components. Sonnet: data wiring, cart, alias-aware search |
| D. Admin and accounts | Lead B | Haiku: tables and forms. Sonnet: discounts, aliases, invites |
| QA | Sonnet, fresh context | Playwright smoke tests; security review of RLS and checkout |

The orchestrating session sequences phases, settles conflicts and reports.

## 9. Phases

0. **Foundations** (alone, first): scaffold, design tokens, placeholder logo, schema,
   shared types, connector interface, seed data.
1. **Parallel build**: A models and renders; B sync, auth, pricing, checkout; C pages;
   D admin.
2. **Wire-up**: renders into the hero; cart to Stripe to Acrium order; discounts and
   aliases end to end.
3. **Verify**: tests, security review, mobile performance, Vercel preview.

## 10. CI, deploys and failure handling

Deploys
- Vercel's GitHub integration: every merge to `main` deploys to production; every
  pull request gets its own preview URL. No custom deploy scripts.
- `main` is protected: changes arrive by pull request and must pass CI.
- Database migrations are forward-only and backward-compatible, applied by a GitHub
  Action on merge to `main`, before the new site version goes live.

CI (GitHub Actions, on every pull request)
- Type check, lint, unit tests (pricing, discounts, tax, freight, alias lookup).
- Production build.
- Database tests: migrations apply cleanly on a fresh database; security rules
  checked (a member cannot read another workspace's aliases or orders).
- Playwright smoke tests against a local stack: browse, sign in, add to cart,
  checkout with Stripe test mode and the stand-in Acrium connector.

When something breaks
- Bad deploy: Vercel instant rollback to the previous deployment. A failed build
  never replaces the live site.
- Runtime errors: error tracking with alerts (PostHog error tracking or Sentry).
- Acrium down or rate-limited: sync keeps the last good copy; the site stays up and
  shows when stock was last updated. Alert if the sync has failed for 30 minutes.
- Paid but the Acrium order failed (not a stock problem): the order is kept as
  "pending fulfilment", retried automatically, and flagged in the admin inbox.
  Money is never taken silently without an order record.
- Stripe webhooks are idempotent, so retries cannot double-create orders.
- `/api/health` reports database, last sync time and Stripe webhook status.

## 11. Needed before launch (none block the build)

1. Crusher Life Supabase org and project.
2. Stripe account keys. Tax rates and freight rules entered in the admin panel.
3. Crusher Life workspace in Acrium, an API key with "Allow writes", and inventory
   entered with the `Machine` / `Part` category convention.
4. Real logo, contact details, domain.
5. A Vercel project connected to this repository (owner's account), with
   environment variables set.
