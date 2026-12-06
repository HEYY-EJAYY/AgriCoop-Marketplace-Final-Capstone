# Agent notes

Rules from WORK-ORDER-01 and its amendments (Dec 5, 2026). They replace the
earlier "always deploy when creating a fix" rule.

## Roles

- The development agent changes code, pushes and deploys. A separate reviewer
  session runs the database gate; Ej relays between them.

## Push and deploy

- Push to `finish/agricoop-complete` and deploy without asking, but only after
  `pnpm check`, `pnpm test` and `pnpm build` all pass locally.
- Deploy via Vercel: create a production deployment pinned to the exact commit
  SHA (`create_deployment` with `gitSource` github org/repo/ref/sha and
  `target: "production"`), wait for READY, confirm the
  `agricoop-marketplace-final-capstone.vercel.app` alias, and smoke-test the
  live routes (`/`, `/marketplace`, `/privacy`, `/auth`, a product page,
  `/api/health`, plus the routes the change touches; no console errors on
  `/marketplace`). Project `prj_LCxJgY2qeXdRNBgOnTeXvJbgXXDI`, team
  `team_LtSA5AC82wgxRFMGAzHCHIWR`.
- After every push, report the commit hash, what changed, check/test/build
  results and the deployment ID. End with "Waiting for DB gate on <hash>" if a
  migration was added, otherwise "Ready for review".

## Production database

- Local and production share the same Supabase database. Never run
  destructive tests, resets or seeds against it.
- Apply a migration to production only after the reviewer replies
  "DB gate passed for <hash>" (the gate runs every migration on a disposable
  Postgres 16: `suite.mjs`, `pnpm db:test:rls`, signed-in sweep).
- Before each production change, take a backup (`pg_dump` of `agricoop_app`
  and `public`, kept outside the repo) or at least a timestamped snapshot of
  the objects being changed, with rollback SQL.
- Apply through `apply_migration` so `supabase_migrations` records it, then
  rename the repo file to the recorded version (the file takes the
  production version, as with `20261204220853` and `20261205002052`).

## Signed-in checks on production

- Use Ej's existing accounts only; create no new ones. Ej signs in himself in
  the browser pane; the agent never types or sees passwords.
- Put "QA test" in the buyer note of every test order or quotation, then
  cancel or archive it afterwards. Never hard-delete.
- Blur or crop emails, phone numbers and addresses in screenshots.

## Never

- Commit secrets or `.env` files; change real user records; disable RLS or
  security checks to make a test pass; invent test results.

## Verification

- `pnpm check` (tsc), `pnpm test` (vitest), `pnpm build` before committing.
- Playwright e2e specs are restricted to localhost and credential-gated via
  `QA8_*` env vars; they skip without them.
- The local production build (`pnpm start`) uses a single database connection
  (`max: 1` in `server/db.ts`), so parallel e2e runs queue behind each other
  locally. Run Playwright with `--workers=1` or `2` against a local server.
