# AgriCoop handover

**Start here.** AgriCoop is a cooperative farm marketplace: farmers list produce through their cooperative, buyers order for pickup or delivery and pay in cash, by QR receipt or (optionally) online through PayMongo QR Ph, cooperative officers approve listings, orders and payments, and a System Admin runs the platform. Pages update live across users.

## Where everything is

| What | Where |
| --- | --- |
| Live site | https://agricoop-marketplace-final-capstone.vercel.app |
| Health check | https://agricoop-marketplace-final-capstone.vercel.app/api/health |
| Code | https://github.com/HEYY-EJAYY/AgriCoop-Marketplace-Final-Capstone (`main` = production, auto-deploy on merge) |
| Hosting | Vercel project `agricoop-marketplace-final-capstone`, team `ejay5`, region sin1 — https://vercel.com/ejay5/agricoop-marketplace-final-capstone |
| Database, sign-in, files, realtime | Supabase project `adxprwseqawqrwuijata` — https://supabase.com/dashboard/project/adxprwseqawqrwuijata |
| Online payments (optional, test mode) | PayMongo, webhook `/api/webhooks/paymongo` |
| CI, backups, uptime, E2E | GitHub Actions — https://github.com/HEYY-EJAYY/AgriCoop-Marketplace-Final-Capstone/actions |
| Analytics | Vercel → Analytics and Speed Insights |
| Final report and QA evidence | [`FINAL-REPORT-2.md`](../FINAL-REPORT-2.md), `docs/qa/` |

## Read next

| Document | For |
| --- | --- |
| [`ADMIN_GUIDE.md`](ADMIN_GUIDE.md) | System Admin and Cooperative Officer |
| [`USER_GUIDE_BUYER.md`](USER_GUIDE_BUYER.md), [`USER_GUIDE_SELLER.md`](USER_GUIDE_SELLER.md) | Buyers and farmers |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | Diagram, data flow, realtime, payments, environments |
| [`OPERATIONS.md`](OPERATIONS.md) | Deploy, roll back, back up/restore, rotate secrets, monitoring, site down |
| [`REALTIME.md`](REALTIME.md) | Live updates: tables, security, limits, troubleshooting |
| [`PAYMONGO.md`](PAYMONGO.md) | Pay Online (instant): test mode, simulator, going live, Jan 29 2027 deadline |
| [`DATABASE.md`](DATABASE.md), [`RESTORE.md`](RESTORE.md), [`ENVIRONMENT.md`](ENVIRONMENT.md), [`RLS_POLICY_MATRIX.md`](RLS_POLICY_MATRIX.md) | Schema, restore, env vars, access rules |
| [`COSTS_AND_LIMITS.md`](COSTS_AND_LIMITS.md) | Free-tier limits and what to upgrade first |
| [`OWNERSHIP_TRANSFER.md`](OWNERSHIP_TRANSFER.md) | Moving every account to the client and revoking Ej's and the agent's access |
| [`CREDENTIALS_SHEET.md`](CREDENTIALS_SHEET.md) | Logins to fill in privately |
| [`KNOWN_LIMITATIONS.md`](KNOWN_LIMITATIONS.md) | What is not done or has limits |
| [`FEATURE_MATRIX.md`](FEATURE_MATRIX.md), [`MANUSCRIPT_CHANGES.md`](MANUSCRIPT_CHANGES.md) | Features per role with tests; what the thesis must update |
| [`E2E.md`](E2E.md), [`UX_DECISIONS.md`](UX_DECISIONS.md) | Test suites; design decisions |

PDF copies of the guides and key documents are in `docs/pdf/`. Old reports are in `docs/archive/` (history only; they may contradict the current system).

## Accounts

One working account per role exists on production (System Admin ×2, Cooperative Officer, Buyer, Seller) plus demo accounts ending in `@agricoop.demo`. Emails and passwords are not in the repository: fill in [`CREDENTIALS_SHEET.md`](CREDENTIALS_SHEET.md) by hand. The E2E tests read the role accounts from `.env.e2e` locally and from the `E2E_*` GitHub secrets.

## Ground rules for changes

1. Branch → pull request into `main` → CI (`DB RLS harness`, `Secret scan`, Vercel preview) green → merge. Production deploys automatically.
2. New features stay behind toggles that default off.
3. Schema changes: backup first, then migration + history row in one transaction (`OPERATIONS.md`).
4. Never run seeds, resets or destructive tests against the shared database; use the local QA stack (`README.md`).
5. Test data is labelled `E2E TEST <timestamp>` and cleaned up by the specs.
