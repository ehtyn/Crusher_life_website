# Crusher Life website

Storefront for crusher parts (checkout), whole machines and engineering (inquiries).
Next.js 15 (App Router, TypeScript), Tailwind v4, Postgres/Supabase with row level
security, Stripe Checkout, Acrium inventory. Spec: [PLAN.md](PLAN.md). Assumptions:
[docs/DECISIONS.md](docs/DECISIONS.md).

## Run locally

Needs Node 22 and Postgres 15+ on `localhost:5432` (user `postgres`, password `postgres`,
or set `DATABASE_URL`). Nothing else: by default the site uses a fake Acrium with seed
inventory, a mock payment page and local email/password auth.

```bash
npm ci
cp .env.example .env.local        # optional; defaults work
npm run db:setup                  # drop + create DB, apply migrations, sync fake inventory, seed fixtures
npm run dev                       # http://localhost:3000
```

Demo accounts (password `crusher-demo-2026`): `admin@crusherlife.test` (admin),
`owner@graniteridge.test` (workspace with discounts and SKU aliases),
`buyer@graniteridge.test`, `owner@northline.test` (no aliases, Ontario tax),
`owner@basaltworks.test` (tax-exempt), `solo@contractor.test` (user-level discount).

## Checks

```bash
npm run lint && npm run typecheck && npm test && npm run build
npm run test:db        # migrations + RLS + sync/checkout/admin against Postgres (DATABASE_URL)
npm run db:setup && npm run build && npm run e2e   # Playwright smoke, fake Acrium + mock Stripe
```

CI (`.github/workflows/ci.yml`) runs all of the above on every pull request.

## Layout

| Path | What |
|---|---|
| `supabase/migrations/` | Schema, RLS policies, helper functions (forward-only) |
| `supabase/local/auth_shim.sql` | Local stand-in for Supabase roles and `auth.*` (never applied to Supabase) |
| `src/lib/db` | `withUser` (RLS as the signed-in user) and `withService` (trusted jobs) |
| `src/lib/pricing` | Discounts, tax, freight. Integer cents |
| `src/lib/acrium` | `AcriumClient` interface, fake (seed data) and HTTP implementations |
| `src/lib/sync` | Inventory sync (cron `/api/cron/sync`) |
| `src/lib/fulfilment` | Paid order -> Acrium `create_order`, refunds, retries |
| `src/lib/payments` | Stripe Checkout and the mock provider |
| `src/app` | Pages, `/admin`, `/api/*` |

## Going live checklist

Full version, with where every secret goes: [SETUP.md](SETUP.md).

1. **Supabase**: create the Crusher Life org and project. Apply migrations
   (`supabase db push --db-url <direct connection URL>`, or let the GitHub Action do it:
   add repository secret `SUPABASE_DB_URL` in the `production` environment). Do NOT apply
   `supabase/local/auth_shim.sql`. Enable email auth; set Site URL to the domain.
2. **Vercel**: import this repo (Git integration deploys `main` to production, PRs to previews).
   Set environment variables (Production and Preview):
   - `SITE_URL=https://<domain>`
   - `DATABASE_URL` = Supabase pooler URI (transaction mode, port 6543)
   - `AUTH_PROVIDER=supabase`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `STORAGE_PROVIDER=supabase`, `SUPABASE_SERVICE_ROLE_KEY`
   - `ACRIUM_MODE=http`, `ACRIUM_API_ID`, `ACRIUM_API_KEY` (key with "Allow writes" on)
   - `PAYMENTS_PROVIDER=stripe`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`
   - `CRON_SECRET` (any long random string; Vercel Cron sends it)
   - leave `ENABLE_DEV_TOOLS` unset
3. **Stripe**: add a webhook endpoint `https://<domain>/api/stripe/webhook` for
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
   `checkout.session.expired`; copy its signing secret to `STRIPE_WEBHOOK_SECRET`.
   Test with test-mode keys first.
4. **Acrium**: Crusher Life workspace, API key with "Allow writes", inventory categories
   following `Machine: ...` / `Part: ...`. Check `/api/health` shows a recent sync.
5. **First admin**: sign up on the live site, then in the Supabase SQL editor:
   `update public.profiles set is_admin = true where email = '<you>';`
6. **Admin panel**: enter tax rates, freight rules and the free-freight threshold;
   create workspaces, discount groups and SKU aliases.
7. **Branding**: replace `public/brand/*` with the real logo; domain in Vercel.
8. Turn on `main` branch protection requiring the CI checks.
9. Optional: error tracking (PostHog or Sentry) and an uptime check on `/api/health`
   (alerts when `sync.stale` is true for 30 minutes).
