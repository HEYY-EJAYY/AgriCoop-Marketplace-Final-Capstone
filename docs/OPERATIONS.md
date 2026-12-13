# Operations runbook

Production: https://agricoop-marketplace-final-capstone.vercel.app · Health: https://agricoop-marketplace-final-capstone.vercel.app/api/health (expects `{"status":"ok","database":"available"}`).

## Deploy

1. Work on a branch and open a pull request into `main`. Vercel builds a **preview**. Previews have no database keys, so they never touch production (they show the UI only until a staging project is added).
2. Before merging, these must be green on the PR: `DB RLS harness` (typecheck, every unit test, RLS proofs), `Secret scan`, and the Vercel preview build.
3. Merge. Vercel deploys `main` to production automatically (about 1 minute).
4. Check: open `/api/health`, sign in once, and optionally run GitHub → Actions → **E2E (production, every role)** → Run workflow.

Database changes go in **before** the code that needs them (see "Change the database schema").

## Roll back

- **Code:** Vercel → Project → Deployments → pick the last good production deployment → **⋯ → Promote to Production** (instant, no rebuild). Then revert the bad PR on GitHub so `main` matches.
  Direct link: https://vercel.com/ejay5/agricoop-marketplace-final-capstone/deployments
- **Database:** migrations are additive. Each migration file states its rollback SQL in a comment at the top. For data loss, restore a backup (below).

## Change the database schema

1. Write `supabase/migrations/<timestamp>_<name>.sql` (idempotent, with a rollback comment).
2. `pnpm db:test:rls` locally and the CI harness must pass (both apply every migration to a throwaway Postgres).
3. Run the backup workflow (below) and wait for it to pass.
4. Apply the migration **and** its history row in one transaction (Supabase SQL editor or MCP):
   ```sql
   begin;
   -- migration body
   insert into supabase_migrations.schema_migrations (version, name) values ('<timestamp>', '<name>');
   commit;
   ```
5. If a staging project exists, apply the same file there too; then merge the code.

## Back up and restore

- **Automatic:** GitHub Actions → **Nightly production backup** runs every night and keeps 7 days of AES-256-encrypted `pg_dump` files (app schemas, data, RLS, grants, functions, Auth identities).
- **Now:** https://github.com/HEYY-EJAYY/AgriCoop-Marketplace-Final-Capstone/actions/workflows/nightly-db-backup.yml → **Run workflow**.
- **Restore:** [`docs/RESTORE.md`](RESTORE.md) (download, decrypt with `BACKUP_PASSPHRASE`, `pg_restore` into a new Supabase project or a local Postgres).
- Storage files (photos, receipts) are not in the dump. Supabase keeps them; download a bucket from the Supabase Storage UI if you need an offline copy.

## Rotate secrets

Rotate on a schedule (every 6 months) and immediately when someone leaves or a secret may have leaked. Never paste a secret in chat, a ticket or the repo; type it straight into the dashboard or a hidden prompt.

| Secret | Where to rotate | Then update |
| --- | --- | --- |
| **Database password** (caused an outage before: every place that holds it must be updated in the same sitting) | Supabase → Project Settings → Database → Reset database password | 1) Vercel → Settings → Environment Variables → `DATABASE_URL` (Production, Development); 2) GitHub secret `SUPABASE_DB_URL` (Session pooler, port 5432) used by the backup; 3) your local `.env.local`; 4) redeploy production (Deployments → Redeploy). Then check `/api/health` shows `"database":"available"` and run the backup workflow. The local helper `scripts/rotate-db-password.ps1` (not in the repo) does steps 1–3 with hidden prompts. |
| Supabase service role / secret key | Supabase → Project Settings → API Keys → roll | Vercel `SUPABASE_SERVICE_ROLE_KEY` (Production), redeploy |
| Supabase anon key | Same page | Vercel `NEXT_PUBLIC_SUPABASE_ANON_KEY` (Production), redeploy |
| PayMongo secret key / webhook secret | PayMongo dashboard → Developers | Vercel `PAYMONGO_SECRET_KEY`, `PAYMONGO_WEBHOOK_SECRET` (Production), redeploy; see `docs/PAYMONGO.md` |
| Brevo SMTP key | Brevo → SMTP & API → SMTP keys | Supabase → Authentication → Emails → SMTP settings → password |
| Backup passphrase | Generate a new one | GitHub secret `BACKUP_PASSPHRASE`; keep the old one until the last backup made with it expires (7 days) |
| E2E test passwords | Change in the app (Profile) | `.env.e2e` and GitHub secrets `E2E_*` |
| Staging (only if added later) | Same as production, on `agricoop-staging` | Vercel **Preview** env vars; `.env.staging` |

## Monitoring

| What | Where | Notes |
| --- | --- | --- |
| Uptime | GitHub Actions → **Uptime check** (home page + `/api/health`). Recommended addition: an UptimeRobot account owned by the cooperative with two monitors — HTTP(s) `https://agricoop-marketplace-final-capstone.vercel.app/` and Keyword `https://agricoop-marketplace-final-capstone.vercel.app/api/health` (keyword `ok`, alert when missing), every 5 minutes, email alerts | Not set up at handover |
| Uptime schedule | GitHub scheduled workflows are best-effort (observed a few runs per day on free accounts) | Hence the UptimeRobot recommendation |
| Errors | Vercel → Logs / Observability; Supabase → Logs | CSP violations are logged as `[csp]` |
| Traffic and speed | Vercel → Analytics, Speed Insights | Built only when `VITE_VERCEL_ANALYTICS=1` (Production env var) |
| Database health | Supabase → Advisors (security, performance) | Re-run after schema changes |
| Backups | GitHub Actions → Nightly production backup | A failure emails the repo owner |

## When the site is down

1. **Is it everyone?** Open https://agricoop-marketplace-final-capstone.vercel.app/api/health from your phone on mobile data.
2. **`/api/health` says `"database":"unavailable"` or times out:**
   - Supabase status: https://status.supabase.com. Supabase dashboard → project → is it **Paused**? (Free projects pause after a week without traffic.) Click **Restore**.
   - Was the database password changed? Then `DATABASE_URL` in Vercel is stale: follow "Rotate secrets → Database password" and redeploy.
   - Supabase → Reports → Database: connections or disk full (free plan: 500 MB).
3. **The page itself fails (5xx, blank page):**
   - Vercel status: https://www.vercel-status.com. Vercel → Deployments: did the last deployment fail or break? Promote the previous one (see Roll back).
   - Vercel → Usage: Hobby limits reached? Functions or bandwidth stop until the next cycle; upgrading to Pro restores service immediately.
4. **Only sign-in or emails fail:** Supabase → Authentication → Logs; Brevo → Transactional → Logs (daily limit 300 on free). An `Unauthorized IP address` error means Supabase is sending from a new IP: Brevo → Security → Authorized IPs → authorize it (Supabase's current IP: 52.77.142.121).
5. **Only Pay Online fails:** SuperAdmin → Settings → switch "Pay Online (instant)" off; buyers fall back to QR receipt or cash. Check PayMongo status and webhook deliveries.
6. Write down what happened, the time, and the fix in the repo's issues.
