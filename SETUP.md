# Setup

How to take this repository from "runs on demo data" to a live Crusher Life site,
and where every secret goes. For running it on your own machine, see
[README.md](README.md#run-locally).

## The rule for secrets

**No secret is ever committed to this repository.** The repo only holds
`.env.example`, which lists every setting with a safe placeholder.

| Where you are | Where settings live |
|---|---|
| Your own machine | `.env.local` (copy of `.env.example`; git-ignored) |
| The live site and previews | Vercel: Project Settings, Environment Variables |
| The database migration job | GitHub: Settings, Environments, `production`, secret `SUPABASE_DB_URL` |

If a secret is ever pasted into a file, a commit, an issue or a chat, treat it as
leaked and generate a new one.

## Accounts you need

1. **Supabase**: an organisation and one project for Crusher Life (database, login, file
   storage). The free plan is the intended plan. Know its limits: a monthly cap on data
   transferred out, a database size cap, and projects that sit idle for a week can be
   paused. The inventory sync runs every few minutes, which keeps the project active.
   Check current limits on Supabase's pricing page.
2. **Vercel**: a project on a **paid plan**, connected to this GitHub repository. Scheduled
   jobs run every 5 and 10 minutes (`vercel.json`); the free plan only allows once a day,
   and it is for non-commercial use.
3. **Stripe**: the account that will receive payments.
4. **Acrium**: a Crusher Life workspace holding the inventory.

## Every setting

Set these in Vercel for both Production and Preview. "Secret" means server-only:
never prefix it with `NEXT_PUBLIC_`, never put it in client code.

| Setting | Live value | Secret | Where to get it |
|---|---|---|---|
| `SITE_URL` | `https://<your domain>` | no | Your domain |
| `DATABASE_URL` | Supabase pooler URI, transaction mode, port 6543 | **yes** | Supabase: Project Settings, Database, Connection string |
| `DATABASE_POOL_MAX` | `5` | no | Leave as is |
| `AUTH_PROVIDER` | `supabase` | no | Fixed value |
| `SESSION_SECRET` | long random string | **yes** | Generate: `openssl rand -hex 32` |
| `NEXT_PUBLIC_SUPABASE_URL` | project URL | no | Supabase: Project Settings, API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon / publishable key | no (public by design) | Supabase: Project Settings, API |
| `SUPABASE_SERVICE_ROLE_KEY` | service role key | **yes** | Supabase: Project Settings, API |
| `STORAGE_PROVIDER` | `supabase` | no | Fixed value |
| `ACRIUM_MODE` | `http` | no | Fixed value (`fake` = demo inventory) |
| `ACRIUM_API_URL` | `https://acriumautomated.com/api/v1/` | no | Leave as is |
| `ACRIUM_API_ID` | the workspace's project id | no | Acrium: Settings, API (shown beside the key) |
| `ACRIUM_API_KEY` | the API key | **yes** | Acrium: Settings, API, Generate. Shown once |
| `PAYMENTS_PROVIDER` | `stripe` | no | Fixed value (`mock` = fake payment page) |
| `STRIPE_SECRET_KEY` | `sk_live_...` (use `sk_test_...` first) | **yes** | Stripe: Developers, API keys |
| `STRIPE_WEBHOOK_SECRET` | `whsec_...` | **yes** | Stripe: the webhook endpoint you create in step 4 |
| `CRON_SECRET` | long random string | **yes** | Generate: `openssl rand -hex 32` |
| `ENABLE_DEV_TOOLS` | leave unset | n/a | Never set on a live site |

One more secret lives in GitHub, not Vercel:

| Setting | Value | Where it goes |
|---|---|---|
| `SUPABASE_DB_URL` | Supabase **direct** connection URL (port 5432) | GitHub: Settings, Environments, `production`, Secrets |

## Steps, in order

1. **Supabase.** Create the project. Enable email sign-in and set its Site URL to your
   domain. Do not run `supabase/local/auth_shim.sql` there; it is only for local Postgres.
2. **Database schema.** Add the `SUPABASE_DB_URL` secret in GitHub (table above). The
   `migrations` workflow applies `supabase/migrations/` on every merge to `main`. To do
   it by hand instead: `supabase db push --db-url <direct connection URL>`.
3. **Vercel.** Import the repository. Add every setting from the table. Merges to
   `main` deploy to production; pull requests get preview URLs.
4. **Stripe.** Add a webhook endpoint at `https://<your domain>/api/stripe/webhook` for
   `checkout.session.completed`, `checkout.session.async_payment_succeeded` and
   `checkout.session.expired`. Copy its signing secret into `STRIPE_WEBHOOK_SECRET`.
   Run a test-mode order before switching to live keys.
5. **Acrium.**
   - Generate the API key and put it in `ACRIUM_API_KEY`.
   - Switch on **Allow writes** for that key (owner only). Without it every checkout
     fails; the site reports this in `/api/health` and the admin inbox.
   - Name inventory categories `Machine: ...` for whole machines and `Part: ...` for
     parts. That prefix decides which page an item appears on.
   - Generating a new key replaces the old one, so update Vercel at the same time.
6. **First admin.** Sign up on the live site, then in the Supabase SQL editor run:
   `update public.profiles set is_admin = true where email = '<your email>';`
7. **Admin panel.** Enter tax rates, freight rules and the free-freight threshold.
   Create workspaces, discount groups and SKU aliases.
8. **Branding.** Replace the files in `public/brand/` with the real logo. Add the
   domain in Vercel.
9. **Protect `main`.** In GitHub, require the CI checks before merging.

## Check that it worked

Open `https://<your domain>/api/health`. It should report the database as up, a recent
inventory sync, payments in `stripe` mode and Acrium in `http` mode. A status of
`misconfigured` names what is missing. The site refuses to take payments until Stripe,
the real Acrium API and Supabase login are all configured.

## Not verified yet

The site has only ever run against local Postgres, the fake Acrium and the mock payment
page. Supabase login and storage, real Stripe and the real Acrium API are written but
have not been run against the real services. Expect to fix small things on first contact.
