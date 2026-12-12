# AgriCoop Marketplace

AgriCoop is a cooperative-centred farm marketplace. Farmers (sellers) list produce through their cooperative, buyers order it for pickup or delivery and pay in cash, by QR receipt or (optionally) online through PayMongo QR Ph, and cooperative officers approve listings, orders and payments. A System Admin runs the platform. Pages update live.

| | |
| --- | --- |
| Live site | https://agricoop-marketplace-final-capstone.vercel.app |
| Health | https://agricoop-marketplace-final-capstone.vercel.app/api/health |
| Code | https://github.com/HEYY-EJAYY/AgriCoop-Marketplace-Final-Capstone (`main` = production, auto-deploys) |
| Start here | [`docs/HANDOVER.md`](docs/HANDOVER.md) |
| Final report | [`FINAL-REPORT-2.md`](FINAL-REPORT-2.md) |

## Stack

- **Web:** React 19, Vite 7, Wouter, Tailwind CSS 4 (`client/`)
- **API:** Express 4 + tRPC 11 as one Vercel serverless function (`api/index.ts` → `server/`)
- **Data:** Supabase Postgres (schema `agricoop_app`, row-level security on every table), Drizzle ORM (`drizzle/pg-schema.ts`), SQL migrations in `supabase/migrations/`
- **Platform:** Supabase Auth, Storage and Realtime; Vercel hosting, Image Optimization, Web Analytics and Speed Insights; PayMongo (optional); GitHub Actions (CI, RLS harness, secret scan, nightly backup, uptime, E2E)

`drizzle/schema.ts` and `drizzle/*.sql` are legacy MySQL files and are not used.

## Quick start (local)

Requirements: Node 22, pnpm 10 (`corepack enable`).

```powershell
corepack pnpm install
copy .env.example .env.local   # fill in values; never commit them
corepack pnpm check            # typecheck
corepack pnpm test             # unit and integration tests
corepack pnpm build            # production build
corepack pnpm dev              # http://localhost:3000
```

`.env.local` normally points at the **production** database, so never run seeds, resets or destructive tests with it. For the database security tests use a throwaway local Postgres:

```powershell
docker compose -f scripts/db-test/docker-compose.yml up -d --wait
$env:TEST_DATABASE_URL = "postgresql://agricoop_login:agricoop_test_password@127.0.0.1:45432/agricoop_test"
node scripts/db-test/setup.mjs
corepack pnpm db:test:rls
```

The harness refuses any non-localhost database. CI runs the same harness on every pull request.

## Tests

| Command | What |
| --- | --- |
| `pnpm test` | 113 files, 708 tests (24 database tests skip without `TEST_DATABASE_URL`) |
| `pnpm db:test:rls` | RLS / grants / realtime-scope proofs against local Postgres (33 tests) |
| `pnpm e2e` | Production end-to-end: every role, realtime across two users, live chat (needs `.env.e2e`); PayMongo with `E2E_PAYMONGO=1` |
| `node scripts/qa/sweep.mjs` | Read-only production QA: axe, console errors, failed requests, overflow, cross-browser screenshots |
| `node scripts/loadtest.mjs` | Read-only load test (50 users × 120 s) |

## Documentation

| Document | For |
| --- | --- |
| [`docs/HANDOVER.md`](docs/HANDOVER.md) | Single entry point |
| [`docs/ADMIN_GUIDE.md`](docs/ADMIN_GUIDE.md), [`docs/USER_GUIDE_BUYER.md`](docs/USER_GUIDE_BUYER.md), [`docs/USER_GUIDE_SELLER.md`](docs/USER_GUIDE_SELLER.md) | How each role uses the site (PDFs in `docs/pdf/`) |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`docs/REALTIME.md`](docs/REALTIME.md), [`docs/PAYMONGO.md`](docs/PAYMONGO.md), [`docs/DATABASE.md`](docs/DATABASE.md) | How it works |
| [`docs/OPERATIONS.md`](docs/OPERATIONS.md), [`docs/RESTORE.md`](docs/RESTORE.md), [`docs/ENVIRONMENT.md`](docs/ENVIRONMENT.md) | Running it |
| [`docs/COSTS_AND_LIMITS.md`](docs/COSTS_AND_LIMITS.md), [`docs/OWNERSHIP_TRANSFER.md`](docs/OWNERSHIP_TRANSFER.md), [`docs/CREDENTIALS_SHEET.md`](docs/CREDENTIALS_SHEET.md), [`docs/KNOWN_LIMITATIONS.md`](docs/KNOWN_LIMITATIONS.md) | Handing it over |
| [`docs/FEATURE_MATRIX.md`](docs/FEATURE_MATRIX.md), [`docs/MANUSCRIPT_CHANGES.md`](docs/MANUSCRIPT_CHANGES.md), [`MANUSCRIPT_COMPLIANCE.md`](MANUSCRIPT_COMPLIANCE.md) | Thesis alignment |

Older reports are kept in `docs/archive/` for history only.

## License

MIT (see `LICENSE`).
