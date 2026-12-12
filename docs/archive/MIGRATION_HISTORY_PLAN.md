# Migration history plan (file → production version)

Status: **done 2026-12-07 (history table only).** Backup `agricoop-backup-20261207T0558Z` was taken first.

## What was done (2026-12-07)

1. **Objects verified.** A database built from all 69 repo files was compared with production's
   catalogue (tables, columns, indexes, functions, policies, triggers in `agricoop_app` and
   `agricoop_private`, plus storage policies). Nothing is missing in production except two index
   *names* whose equivalents exist: `transactions_order_id_idx` (the same unique index on
   `orderId`) and `cooperatives_normalized_name_location_uidx` (the later, stricter
   name + location rule).
2. **Renaming was rejected.** Renaming group B files to production's versions reorders them, and a
   fresh database no longer builds (`ux_inbox_and_indexes` would run before the helper functions it
   uses). The files keep their names.
3. **History recorded.** In one transaction, 57 rows were added to
   `supabase_migrations.schema_migrations`, one per repo file whose version was missing (groups B
   and C). Every repo file is now recorded (69/69). No schema object or data was changed.
4. **Left as is:** 49 older rows with no matching file (the 37 superseded group-B versions and the
   12 group-D rows). They are harmless for the app. The Supabase CLI lists them as "remote only";
   to clear that, mark them reverted with `supabase migration repair --status reverted <version>`
   (this deletes only those history rows, so take a backup first).

## Original analysis

The sections below are the read-only comparison from 2026-12-07 that led to the steps above.

## Why they differ

Most November migrations were applied to production with `apply_migration`, which records a
fresh timestamp, while the repo kept its hand-chosen filenames. Some files were run by hand
(SQL editor), so production has the objects but no history row. A few early production rows
predate the repo files or were applied twice under the same name.

## Summary

| Group | Count | Meaning |
| --- | --- | --- |
| A. Same version in both | 10 | Nothing to do. |
| B. Same name, different version | 37 | Production has it; rename the repo file to the production version. |
| C. File with no production record | 21 | Verify the objects exist in production; then record it (or apply it through the DB gate if something is missing). |
| D. Production record with no file | 12 | Early or duplicate applications; keep the history rows, add no files. |

## A. Same version (10)

- `20261204220853_private_rls_helper_schema.sql`
- `20261205002052_order_history_sequence_grant.sql`
- `20261205002059_realtime_drop_users.sql`
- `20261205135351_order_client_request_id.sql`
- `20261205135356_user_privacy_consent.sql`
- `20261210000000_qr_issue_reports.sql`
- `20261211000000_coop_pickup_qr_scope.sql`
- `20261212000000_qr_report_hide_function.sql`
- `20261213000000_anon_users_verification_status_grant.sql`
- `20261214000000_cooperative_pickup_address.sql`

## B. Rename to the production version (37)

| Repo file | Production version | How matched |
| --- | --- | --- |
| `20261117180000_ux_inbox_and_indexes.sql` | `20261117120804` | name match (first of 2) |
| `20261117200000_avatars_and_profile_image_grants.sql` | `20261117130342` | name match |
| `20261117210000_payment_fulfillment_coop_orders.sql` | `20261117134139` | name match |
| `20261117211000_payment_fulfillment_column_grants.sql` | `20261117140340` | name match |
| `20261117220000_write_grants_and_profile_role_sync.sql` | `20261117155630` | name match |
| `20261118022138_system_payment_admin_only.sql` | `20261118022327` | name match |
| `20261118041000_login_lookup_no_payment_columns.sql` | `20261118031618` | name match |
| `20261118043000_registration_insert_column_contract.sql` | `20261118033253` | name match |
| `20261118120000_part2_registration_applications_order_archive.sql` | `20261118043419` | name match (first of 2) |
| `20261118121000_buyer_order_archive_channel.sql` | `20261118043423` | name match (first of 2) |
| `20261118130000_part2_insert_grants_apps_and_products.sql` | `20261118052138` | name match |
| `20261118140000_registration_cooperative_assign_guard.sql` | `20261118053344` | name match |
| `20261118141000_registration_coop_assign_guard_fallthrough.sql` | `20261118054212` | name match |
| `20261118150000_cooperative_address_soft_delete_duplicates.sql` | `20261118055501` | name match |
| `20261118160000_product_listing_soft_delete.sql` | `20261118060859` | name match |
| `20261118170000_product_soft_delete_deleted_by_guard.sql` | `20261118063635` | name match |
| `20261118180000_buyer_server_cart_items.sql` | `20261118064951` | name match |
| `20261118190000_user_soft_delete_columns.sql` | `20261118070918` | name match |
| `20261118200000_products_update_owner_or_staff.sql` | `20261118071553` | name match |
| `20261118210000_thread_state_dedicated_archive_channels.sql` | `20261119121237` | name match |
| `20261118220000_cooperative_association_listing_move.sql` | `20261119121259` | name match |
| `20261118230000_user_soft_delete_actor_guard.sql` | `20261119123210` | name match |
| `20261118231000_cooperative_association_request_guard.sql` | `20261119123238` | name match |
| `20261118240000_cooperative_admin_scope.sql` | `20261119123400` | name match |
| `20261118250000_cooperative_association_review_security.sql` | `20261119123418` | name match |
| `20261118260000_authz_helper_hardening.sql` | `20261119123519` | name match |
| `20261118270000_anon_deleted_seller_browse.sql` | `20261119123427` | name match |
| `20261118280000_public_legacy_rls_hardening.sql` | `20261119123617` | name match |
| `20261118290000_server_only_audit_writer.sql` | `20261119124304` | name match |
| `20261118300000_registration_deleted_email_check.sql` | `20261119192430` | name match |
| `20261118310000_order_create_lock_helpers.sql` | `20261120025427` | name match |
| `20261118320000_order_history_insert_policy.sql` | `20261120030124` | name match (first of 2) |
| `20261120120000_audit_actions_and_paymentproof_seq.sql` | `20261120043302` | name match (first of 2) |
| `20261120130000_product_fulfillment_classification.sql` | `20261120043537` | name match |
| `20261120131000_fulfillment_column_grants.sql` | `20261120043546` | name match (first of 2) |
| `20261120140000_storage_proof_upload_policies.sql` | `20261120062606` | name match |
| `20261202000000_support_ticket_owner_reply.sql` | `20261120115225` | name match |

## C. Not recorded in production (21)

| Repo file | Action |
| --- | --- |
| `20261117100000_auth_profile_access.sql` | Check every object it creates (tables, columns, functions, policies, grants, indexes) exists in production; if all present → record with `migration repair --status applied`; if any missing → apply through the DB gate. |
| `20261117105000_active_application_tables.sql` | Check every object it creates (tables, columns, functions, policies, grants, indexes) exists in production; if all present → record with `migration repair --status applied`; if any missing → apply through the DB gate. |
| `20261117110000_transaction_payment_option.sql` | Check every object it creates (tables, columns, functions, policies, grants, indexes) exists in production; if all present → record with `migration repair --status applied`; if any missing → apply through the DB gate. |
| `20261117120000_profile_verification_submissions.sql` | Check every object it creates (tables, columns, functions, policies, grants, indexes) exists in production; if all present → record with `migration repair --status applied`; if any missing → apply through the DB gate. |
| `20261117130000_app_security_helpers.sql` | Check every object it creates (tables, columns, functions, policies, grants, indexes) exists in production; if all present → record with `migration repair --status applied`; if any missing → apply through the DB gate. |
| `20261117131000_marketplace_rls_grants.sql` | Check every object it creates (tables, columns, functions, policies, grants, indexes) exists in production; if all present → record with `migration repair --status applied`; if any missing → apply through the DB gate. |
| `20261117132000_secure_audit_notification_writes.sql` | Check every object it creates (tables, columns, functions, policies, grants, indexes) exists in production; if all present → record with `migration repair --status applied`; if any missing → apply through the DB gate. |
| `20261117133000_payment_proofs_id_default.sql` | Check every object it creates (tables, columns, functions, policies, grants, indexes) exists in production; if all present → record with `migration repair --status applied`; if any missing → apply through the DB gate. |
| `20261117140000_anon_marketplace_browse_perf.sql` | Check every object it creates (tables, columns, functions, policies, grants, indexes) exists in production; if all present → record with `migration repair --status applied`; if any missing → apply through the DB gate. |
| `20261117150000_orders_demo_seed_key.sql` | Check every object it creates (tables, columns, functions, policies, grants, indexes) exists in production; if all present → record with `migration repair --status applied`; if any missing → apply through the DB gate. |
| `20261120150000_quotation_request_lock_helpers.sql` | Check every object it creates (tables, columns, functions, policies, grants, indexes) exists in production; if all present → record with `migration repair --status applied`; if any missing → apply through the DB gate. |
| `20261120160000_counterparty_user_visibility.sql` | Check every object it creates (tables, columns, functions, policies, grants, indexes) exists in production; if all present → record with `migration repair --status applied`; if any missing → apply through the DB gate. |
| `20261120170000_notifications_realtime_messaging_fixes.sql` | Check every object it creates (tables, columns, functions, policies, grants, indexes) exists in production; if all present → record with `migration repair --status applied`; if any missing → apply through the DB gate. |
| `20261120180000_seller_initiated_order_conversations.sql` | Check every object it creates (tables, columns, functions, policies, grants, indexes) exists in production; if all present → record with `migration repair --status applied`; if any missing → apply through the DB gate. |
| `20261120190000_performance_indexes.sql` | Check every object it creates (tables, columns, functions, policies, grants, indexes) exists in production; if all present → record with `migration repair --status applied`; if any missing → apply through the DB gate. |
| `20261201000000_order_approval_delivery.sql` | Check every object it creates (tables, columns, functions, policies, grants, indexes) exists in production; if all present → record with `migration repair --status applied`; if any missing → apply through the DB gate. |
| `20261201010000_notification_fulfillment_type.sql` | Check every object it creates (tables, columns, functions, policies, grants, indexes) exists in production; if all present → record with `migration repair --status applied`; if any missing → apply through the DB gate. |
| `20261203000000_product_online_payment_toggle.sql` | Check every object it creates (tables, columns, functions, policies, grants, indexes) exists in production; if all present → record with `migration repair --status applied`; if any missing → apply through the DB gate. |
| `20261204000000_coop_admin_application_verification.sql` | Check every object it creates (tables, columns, functions, policies, grants, indexes) exists in production; if all present → record with `migration repair --status applied`; if any missing → apply through the DB gate. |
| `20261205000000_permanent_user_deletion.sql` | Check every object it creates (tables, columns, functions, policies, grants, indexes) exists in production; if all present → record with `migration repair --status applied`; if any missing → apply through the DB gate. |
| `20261206120000_advisor_rls_initplan_and_indexes.sql` | Pending DB gate (advisor fixes, approved 2026-12-06); applied through the gate, it gets its own row. |

## D. Production rows without a file (12)

- `20261016115411` enable_roles_rls_deny_api
- `20261016120149` create_agricoop_postgres_schema
- `20261117120834` ux_inbox_and_indexes
- `20261118043642` part2_registration_applications_order_archive
- `20261118043659` part2_notification_allowlist_coop_admin_apps
- `20261118043701` buyer_order_archive_channel
- `20261120030204` order_history_insert_grant
- `20261120030307` order_history_sequence_usage
- `20261120030310` order_history_insert_policy
- `20261120044556` audit_actions_and_paymentproof_seq
- `20261120044600` fulfillment_column_grants
- `20261120051330` cooperatives_authenticated_dml_grants

These stay as they are. Several are second applications of a migration whose first row is
matched in group B (for example `ux_inbox_and_indexes` and `order_history_insert_policy`).

## Procedure (Part 5)

1. Take a fresh backup (nightly artifact from today) before touching the history.
2. Group C: for each file, run read-only existence checks in production
   (`to_regclass`, `to_regprocedure`, `information_schema.columns`, `pg_policies`,
   `has_*_privilege`, `pg_indexes`). Record results in this file.
3. Group B: `git mv` each file to `<production version>_<name>.sql`. Order in the local
   harness must still apply cleanly: rebuild the local database from scratch and run
   `pnpm db:test:rls` plus the QA suite.
4. Group C files whose objects all exist: `supabase migration repair --status applied <version>`
   (or insert the version/name row, as done for 20261210–20261214 on 2026-12-06).
5. Any object missing in production: write it up for the DB gate; do not record it as applied.
6. Re-run the comparison: every file must have a production row with the same version.
