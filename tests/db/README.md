# DB tests

Run: `DATABASE_URL=postgresql://postgres:postgres@localhost:5432/postgres npm run test:db`
(`DATABASE_URL` is only used to reach the server; each test file makes its own database.)

`helpers.ts` exports `createTestDb(label)`: creates a uniquely named database
(`crusher_test_<label>_<random>`), applies `supabase/local/auth_shim.sql` and every migration,
and returns `{ url, pool, drop }`. Always `await db.drop()` in `afterAll`.

Code under test that uses `src/lib/db` reads `process.env.DATABASE_URL` lazily. Use
`useTestDb(db.url)` (also in helpers.ts) before importing it, then `import()` the module
dynamically inside `beforeAll`; call the returned `restore()` in `afterAll`.
