# Decisions

Assumptions made where PLAN.md is silent. One line each.

- Data access: the server talks to Postgres directly (`pg`) and sets the Supabase `authenticated` role plus JWT claims per transaction, so RLS is enforced identically on local Postgres and on Supabase; trusted jobs (sync, webhooks, order creation) run as the table owner.
- Auth: Supabase Auth in production (`AUTH_PROVIDER=supabase`); a local email/password provider on the same `auth.users` shape for dev, tests and CI.
- Local stack is plain Postgres plus `supabase/local/auth_shim.sql` (roles, `auth.uid()`, `auth.users`), because Docker is not available for `supabase start` here.
- A user belongs to at most one workspace (unique membership); invites are accepted by link and the signed-in email must match the invite.
- Checkout requires signing in (orders always have a buyer; discounts and aliases depend on the account).
- Discount rule targets an exact Acrium category (e.g. `Part: Liners`) or all items; percent stored in basis points, amounts in cents.
- Freight: a category rule beats the all-items rule; `per_order` charged once per distinct rule in the cart; free-freight threshold compares parts after discount and does not waive "quoted" items.
- Tax: ship-to region chosen in the cart (workspace default preselected); tax applies to parts after discount, not to freight; unknown regions use the default rate.
- Non-admins who open `/admin` get a 404 (the admin area is not advertised); signed-out visitors are sent to sign in.
- Machines are never sold through the cart, even if a machine SKU is added; they are inquiry-only.
- Human order reference is `CL-<number>` starting at 1001; it is sent to Acrium as `external_ref`, our order UUID as `idempotency_key`.
- Acrium create_order idempotency key is `<order uuid>:<acrium_key_attempt>`; network/timeout retries reuse it, only a definitive insufficient_stock rejection increments the attempt (Acrium stores the first result per key, 409 included).
- Acrium 403 write_not_allowed is a configuration error: the paid order stays `pending_fulfilment` with attention_kind `config`, surfaced in /api/health and the admin inbox.
- Engineering uploads are capped at 4 MB in total (Vercel's 4.5 MB request body limit); larger samples need direct-to-storage uploads later.
- On the live site (`VERCEL_ENV=production` or `PRODUCTION=1`) payments refuse to run unless Stripe, HTTP Acrium and Supabase auth are configured and dev tools are off; `/api/health` reports `misconfigured`.
- A payment that lands on an already-cancelled order is refunded automatically and flagged; a paid amount that differs from the order total is flagged and not sent to Acrium.
- Workspace owners can rename and set a default region; only admins change tax exemption or ownership. Users cannot change their profile email.
- Parts without a matching Blender render and without an Acrium photo show a CSS placeholder; the fake Acrium returns `image_not_found` for them.
