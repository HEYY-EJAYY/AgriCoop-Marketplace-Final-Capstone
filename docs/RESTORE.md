# Restoring an AgriCoop backup

The nightly workflow (`.github/workflows/nightly-db-backup.yml`) keeps 7 days of encrypted
backups as GitHub Actions artifacts named `agricoop-backup-<UTC stamp>`. Each artifact holds:

| File | Contents |
| --- | --- |
| `agricoop-<stamp>.dump.gpg` | `pg_dump --format=custom` of `agricoop_app`, `agricoop_private` and `public`: tables, data, RLS policies, grants, functions |
| `auth-<stamp>.dump.gpg` | data only of `auth.users` and `auth.identities` (sign-in identities) |
| `SHA256SUMS` | checksums of the two encrypted files |

Both files are encrypted with GPG (AES-256) using the `BACKUP_PASSPHRASE` kept in the team
password manager. **The dumps contain personal data (RA 10173).** Restore them only on a
machine you control, delete the decrypted copies as soon as you are done, and never commit them.

## 1. Download and decrypt

1. GitHub → Actions → "Nightly production backup" → pick a run → Artifacts → download.
2. Unzip into an empty folder outside the repository, then check and decrypt (Git Bash on
   Windows, or any shell with `gpg` and `sha256sum`):

```bash
sha256sum -c SHA256SUMS
gpg --decrypt --output agricoop.dump agricoop-<stamp>.dump.gpg   # prompts for BACKUP_PASSPHRASE
gpg --decrypt --output auth.dump     auth-<stamp>.dump.gpg
pg_restore --list agricoop.dump > /dev/null && echo "dump is readable"
```

Use PostgreSQL 17 or newer client tools (production runs 17.x).

## 2a. Restore into a fresh Supabase project (real recovery or staging)

A new Supabase project already has the `auth`, `storage` and `extensions` schemas, the
`anon` / `authenticated` / `service_role` roles and the `postgres` role, so the dump restores
completely. Use the project's **Session pooler** connection string (Dashboard → Connect).

```bash
# 1. Sign-in identities first (data only), so app users can link to them.
pg_restore --dbname "$TARGET_DB_URL" --no-owner --data-only auth.dump
# 2. App schemas, data, policies, grants and functions.
pg_restore --dbname "$TARGET_DB_URL" --no-owner agricoop.dump
```

Then:

1. Recreate the Storage buckets (names and limits are listed in `docs/DATABASE.md`). Storage
   *files* are not in the database dump; download them from the old project's Storage if it
   still exists.
2. Record the migration history so future migrations line up:
   `supabase migration repair --status applied <version>` for every file in `supabase/migrations`.
3. Point Vercel Production at the new project (`DATABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) and redeploy.
4. Check: `/api/health` returns `{"status":"ok","database":"available"}`, sign in as each role,
   open an order, and compare row counts with the source:

```sql
select (select count(*) from agricoop_app.users) users, (select count(*) from agricoop_app.products) products,
       (select count(*) from agricoop_app.orders) orders, (select count(*) from agricoop_app.transactions) transactions,
       (select count(*) from pg_policies where schemaname in ('agricoop_app','public')) policies;
```

## 2b. Restore into a local PostgreSQL (inspection / drill)

Plain PostgreSQL lacks Supabase's schemas and roles. Create them first, then restore:

```bash
createdb -h 127.0.0.1 -p 45432 -U agricoop_login agricoop_restore_test
psql -h 127.0.0.1 -p 45432 -U agricoop_login -d agricoop_restore_test -f scripts/db-test/bootstrap/01_supabase_emulation.sql
psql -h 127.0.0.1 -p 45432 -U agricoop_login -d agricoop_restore_test -c 'create schema if not exists extensions; create extension if not exists "uuid-ossp" with schema extensions; create extension if not exists pgcrypto with schema extensions;'
pg_restore -h 127.0.0.1 -p 45432 -U agricoop_login -d agricoop_restore_test --no-owner agricoop.dump
```

Expected, harmless errors locally: `role "postgres" does not exist` (grants to Supabase's
admin role), `schema "public" already exists`, one foreign-key error on `public.profiles`
(its `auth.users` rows are not restored locally), and the auth data dump failing because the
local `auth` schema is only a stub.

When finished: `dropdb -h 127.0.0.1 -p 45432 -U agricoop_login agricoop_restore_test` and delete
`agricoop.dump`, `auth.dump` and the downloaded artifact.

## Drill record

| Date (UTC) | What | Result |
| --- | --- | --- |
| 2026-12-05 19:13 | Dumped production with the workflow's exact flags; encrypted, checksummed, decrypted (byte-identical) and restored into a local database (2b) | Every app table restored; 106 RLS policies (same as production); `agricoop_private` helpers present; users 15, products 44, orders 14, transactions 14 (identical to production). Auth data needs a real Supabase project (2a), still to be drilled on staging. Decrypted copies and the restored database were deleted afterwards. |
