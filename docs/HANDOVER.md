# AgriCoop handover

AgriCoop is a cooperative marketplace: farmers list produce, buyers order (cash, QR receipt, or
instant QR Ph through PayMongo), and cooperative officers approve listings, orders and payments.

## Where everything is

| What | Where |
| --- | --- |
| Live site | https://agricoop-marketplace-final-capstone.vercel.app |
| Code | https://github.com/HEYY-EJAYY/AgriCoop-Marketplace-Final-Capstone (`main` = production) |
| Hosting | Vercel project `agricoop-marketplace-final-capstone` (team EJAY, region sin1) |
| Database, sign-in, files | Supabase project `adxprwseqawqrwuijata` |
| Payments (optional) | PayMongo account (test mode), webhook `/api/webhooks/paymongo` |
| Backups | GitHub Actions → "Nightly production backup" (7 days, encrypted) |

## Documents

| Read this | For |
| --- | --- |
| `README.md` | Local setup and scripts |
| `docs/guides/BUYER.md`, `SELLER.md`, `OFFICER.md`, `SUPERADMIN.md` | How each role uses the site (with screenshots) |
| `docs/DATABASE.md` | Schemas, tables, buckets, how access/RLS works, how to change the schema |
| `docs/RESTORE.md` | Restoring a backup |
| `docs/ENVIRONMENT.md` | Every environment variable and where it is set |
| `docs/PAYMONGO.md` | The Pay Online (instant) module, setup, refunds, simulator |
| `docs/E2E.md` | The end-to-end tests and their results |
| `docs/PERFORMANCE.md` | Lighthouse and load-test results |
| `docs/SUPABASE_ADVISORS.md` | Remaining Supabase advisor findings |
| `docs/MIGRATION_HISTORY_PLAN.md` | How migration history was aligned |

## Architecture in one paragraph

React 19 + Vite single-page app (`client/`), served by Vercel. One Express + tRPC serverless
function (`api/index.ts` → `server/`) handles all API calls. Every request runs in one Postgres
transaction under the caller's Supabase identity, so row-level security in the database is the
final access check (`server/db.ts`). Drizzle describes the tables (`drizzle/pg-schema.ts`); SQL
migrations in `supabase/migrations/` hold grants and policies. Realtime updates use Supabase
Realtime plus polling fallbacks.

## Accounts

Production has four working accounts, one per role (SuperAdmin "Joan", Cooperative Officer,
Marketplace Buyer, Marketplace Seller). Their emails are in the owner's password manager and in
the `E2E_*` GitHub secrets. Passwords are never stored in the repository.

## Routine operations

| Task | How |
| --- | --- |
| Deploy | Merge a pull request into `main`; Vercel builds and deploys production. Branch pushes only make previews (previews have no database access by design). |
| Before merging | `pnpm check`, `pnpm test`, `pnpm build` (CI runs the RLS harness). Keep new features behind toggles that default off. |
| Database change | `docs/DATABASE.md` → "Changing the schema" (backup first; migration + history row in one transaction). |
| Backup now | GitHub → Actions → "Nightly production backup" → Run workflow. |
| Restore | `docs/RESTORE.md`. |
| Rotate the DB password | Reset it in Supabase, then run `scripts/rotate-db-password.ps1` (local helper; updates Vercel, `.env.local` and the backup secret). |
| Production check | `scripts/e2e-production.ps1` (owner starts it; signs in as the four accounts). |
| Errors | Vercel → Project → Logs / Observability; Supabase → Logs. CSP violation reports appear in Vercel logs as `[csp]`. |

## Security notes

- Secrets live only in Vercel (Production), GitHub secrets and the owner's `.env.local`. Never commit
  `.env*` files.
- The Content-Security-Policy is enforced (`vercel.json`); a new third-party script or image host
  must be added there first.
- Vercel's default firewall blocks heavy scripted traffic from one address (see the load test in
  `docs/PERFORMANCE.md`); that is expected.
- Leaked-password protection in Supabase Auth requires a paid plan (advisor WARN, accepted).

## Known limits and open items

- **Staging**: there is no separate staging Supabase project; local development and production
  share one database, so all testing of writes happens on the local QA stack. A free second
  Supabase project wired only into Vercel Preview would close this gap.
- **Email**: Supabase's built-in email sender is used for sign-up confirmation (low hourly limit).
  For real use, configure custom SMTP (e.g. Resend) in Supabase → Auth → SMTP.
- **Monitoring**: no uptime monitor or analytics yet. Options: Vercel Web Analytics (Project →
  Analytics → Enable) and a free uptime check on `/api/health`.
- **PayMongo**: test mode only; the individual account must be upgraded with business documents
  before Jan 29 2027 to take real payments.
- 49 old rows in the migration history table have no matching file (harmless; see the plan doc).
