# AgriCoop database

Supabase project `adxprwseqawqrwuijata` (PostgreSQL 17.6, region Singapore). Local development and
production share this project, so **never run seeds, resets or destructive tests against it**;
use the local QA stack or `pnpm db:test:rls` (a local Docker/Postgres database) instead.

## Schemas

| Schema | What lives there |
| --- | --- |
| `agricoop_app` | All application tables (below), 32 SQL functions (RLS helpers such as `current_app_user_id()`, `is_staff()`, `shares_cooperative()`, `create_notification()`, order-creation lock helpers). |
| `agricoop_private` | 2 helper functions used inside RLS policies, kept out of the API-exposed schemas. |
| `public` | `profiles` and `roles` (mapped to Supabase Auth users) plus a few legacy tables with RLS on and no app use. |
| `auth`, `storage` | Managed by Supabase (sign-in identities; file buckets). |

Extensions: `pgcrypto`, `uuid-ossp`, `pg_stat_statements`, `supabase_vault`.

The source of truth for table shapes is `drizzle/pg-schema.ts`; the source of truth for grants and
policies is `supabase/migrations/*.sql` (69 files, all recorded in production's migration history,
see `docs/MIGRATION_HISTORY_PLAN.md`). `drizzle/schema.ts` and `drizzle/*.sql` are the old MySQL
design and are **not** used.

## How access works

- Every API request runs in **one transaction** (`withRequestDatabaseScope` in `server/db.ts`) with
  `SET LOCAL ROLE authenticated` (signed in) or `anon` (signed out) and the user's JWT claims, so
  **row-level security applies to everything the app does for a user**.
- A few server-only reads/writes escalate for one step with `withSystemPaymentRead`
  (`server/systemPayment.ts`): system payment settings, PayMongo checkout bookkeeping.
- The PayMongo webhook has no user; it runs as the connection role only **after** its signature is
  verified (`withServiceDatabaseScope`).
- Every table in `agricoop_app` has RLS enabled. Policy summary: `docs/RLS_POLICY_MATRIX.md`.

## Tables (`agricoop_app`)

| Area | Tables |
| --- | --- |
| People | `users` (role, approval, verification, cooperative, soft delete, privacy consent), `profileVerificationSubmissions`, `cooperativeAdminApplications`, `cooperativeAssociationRequests` |
| Cooperatives | `cooperatives` (name, location, pickup address and hours, soft delete) |
| Catalogue | `products` (status, verification, visibility, stock, minimum order, pickup/delivery, online-payment opt-out), `productImages` |
| Buying | `cartItems`, `quotations`, `orders`, `orderItems`, `orderEvents`, `orderHistory` |
| Payments | `payments` (one per order), `paymentEvents` (audit of every payment change), `paymentAttempts` (PayMongo sessions), `paymentProofs` (receipts for manual QR), `paymentOptions` (cooperative QR options), `transactions`, `systemPaymentSettings` (platform toggles incl. `paymongoEnabled`), `systemOnlinePaymentAccounts`, `systemPaymentSettingsAudit`, `paymentWebhookEvents` (PayMongo idempotency), `qrIssueReports` |
| Messaging | `conversations`, `conversationMessages`, `threadStates` (per-user read/archive), `notifications`, `supportTickets`, `supportTicketMessages` |
| Oversight | `auditLogs` (written only by a server-side SECURITY DEFINER function) |

Approximate sizes on 2026-12-07: 15 users, 5 cooperatives, 44 products, 17 orders, 21 payments,
116 notifications, 127 audit entries.

## Storage buckets

Files are **not** in the database backup. Recreate these buckets with the same settings when
restoring into a new project (`docs/RESTORE.md`):

| Bucket | Public | Max size | Allowed types | Holds |
| --- | --- | --- | --- | --- |
| `avatars` | yes | 2 MB | JPEG, PNG, WebP | Profile photos |
| `product-images` | yes | 5 MB | JPEG, PNG, WebP | Listing photos |
| `payment-proofs` | no | 5 MB | JPEG, PNG, WebP | Buyer receipts (manual QR) |
| `profile-verification-documents` | no | 5 MB | JPEG, PNG, WebP | ID documents for verification |
| `coop-admin-applications` | no | 5 MB | JPEG, PNG, WebP, PDF | Cooperative admin application files |
| `seller-payment-qr` | no | 5 MB | JPEG, PNG, WebP | Legacy seller QR codes (no longer used at checkout) |
| `system-payment-qr` | no | 5 MB | JPEG, PNG, WebP | The platform's payment QR (manual online payment) |

Private buckets are read through short-lived signed URLs created by the server after an access check.

## Backups

The nightly GitHub Actions workflow keeps 7 days of encrypted dumps (`docs/RESTORE.md`). Run it by
hand (Actions → "Nightly production backup" → Run workflow) **before any production migration**.

## Changing the schema

1. Add a migration file `supabase/migrations/<YYYYMMDDHHMMSS>_<name>.sql` (additive where possible,
   with grants and RLS policies in the same file) and mirror the shape in `drizzle/pg-schema.ts`.
2. Prove it locally: `pnpm db:test:rls` (fresh local database built from every migration) and add a
   harness test for any new access rule.
3. Take a backup (above), then apply the file **and** its history row in one transaction:
   `insert into supabase_migrations.schema_migrations (version, name, statements) values (...)`.
4. Deploy the code that uses it only after the migration is in production.
