# End-to-end tests

Three Playwright specs in `e2e-prod/` drive the real site with the four role accounts.
Config: `playwright.prod.config.ts`. Run with `pnpm e2e`.

| Spec | What it proves | Runs when |
| --- | --- | --- |
| `roles.spec.ts` | Every role signs in; the consent prompt works; password rule and plain error messages; buyer marketplace → product → cart → checkout (Cash on Pickup) → My Orders; officer approves, seller marks ready, officer records cash; audit log and category dropdown; quotation → **Ordered (#N)**; SuperAdmin pages; 0 CSP violations while signed in; cleanup. | Always (needs the 8 `E2E_*` variables). |
| `paymongo.spec.ts` | Pay Online (instant): toggle on → order → **Pay now** opens PayMongo's hosted page → the signed simulator sends "paid" → `/payment/return` lands on the order showing **Paid** → refund recorded, order cancelled, toggle restored. No QR code is ever paid. | `E2E_PAYMONGO=1` and `PAYMONGO_WEBHOOK_SECRET`. |
| `live.spec.ts` | A chat message and a notification reach the other person's open page without a reload. | Always. |

## Settings

- `E2E_BASE_URL`: the production URL or a local server; anything else is refused.
- `E2E_{BUYER,SELLER,OFFICER,SUPERADMIN}_{EMAIL,PASSWORD}`: the four accounts.
- Locally these come from `.env.e2e` (gitignored), which `scripts/e2e-production.ps1` writes from
  `.env.local`. In GitHub they are repository secrets for `.github/workflows/e2e.yml` (manual run).

## Safety

- Traces and videos are off because they would record typed passwords. Screenshots are explicit,
  with emails, phone numbers and addresses blurred.
- All test data is labelled `E2E TEST <timestamp>` and cleaned up at the end: orders refunded (only
  recorded; no money moves) and cancelled, quotations declined/archived, the buyer's cart restored,
  toggles restored. Created ids are written to `e2e-results/created-ids.json`.
- Results: `e2e-results/summary.json`, `paymongo-summary.json`, `live-summary.json`, `report.json`.

## Running against production

Production sign-ins use the owner's real accounts, so the owner starts the run:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\e2e-production.ps1          # all roles
powershell -ExecutionPolicy Bypass -File scripts\e2e-paymongo-production.ps1  # Pay Online proof
```

## Tidying up test data

In GitHub → Actions → **E2E (production, every role)** → **Run workflow**, tick *Also archive leftover
E2E TEST quotations, orders and chats*. It only touches rows whose note starts with `E2E TEST`, and only
archives them in the buyer's and seller's own views. **Restore** brings them back; nothing is deleted.

## Results so far

| Date | Target | Spec | Result |
| --- | --- | --- | --- |
| 2026-12-07 01:12 UTC | production | roles | 7/7 tests, 38/38 checks, 0 CSP violations, cleanup complete |
| 2026-12-07 05:23 UTC | production | paymongo | 11/11 checks (order #83 paid by signed webhook, then refunded and cancelled; toggle back off) |
| 2026-12-07 | local QA stack | paymongo / live | 11/11, 6/6 |
| 2026-12-30 | production | roles / live | 9/9 tests, passed (panel revisions, PR #26) |
| 2026-12-30 | production | realtime | 11/12: the officer dashboard took longer than 5 s to show a new order (4.9 s on 13 Dec) |

## Local QA stack

The same specs run against a local server (`E2E_BASE_URL=http://localhost:3100`) with the local
Postgres (port 45432), a mock Supabase Auth/Storage on 54321 and, for PayMongo, a mock API on 4599
(`PAYMONGO_API_BASE`, honoured only off Vercel with a loopback `APP_URL`). Unit and access tests:
`pnpm test` and `pnpm db:test:rls`.
