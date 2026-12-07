# Supabase advisors

Re-run on 2026-12-07 after migration `20261206120000_advisor_rls_initplan_and_indexes` (applied 2026-12-07).

## Security

| Lint | Level | Count | Status |
| --- | --- | --- | --- |
| Leaked password protection disabled | WARN | 1 | Needs a paid Supabase plan. Substitute in place: 8+ characters with a letter and a number, enforced by the server sign-up schema, the sign-up/reset/profile forms and Supabase Auth's own password settings. |

## Performance

| Lint | Level | Before (2026-12-06) | After (2026-12-07) | Notes |
| --- | --- | --- | --- | --- |
| auth_rls_initplan | WARN | 18 | **16** | The 2 app policies are fixed. All 16 remaining are on legacy `public` tables (`products`, `inventory`, `orders`, `order_items`, `quotations`, `quotation_items`, `transactions`) that the app does not use. |
| duplicate_index | WARN | 1 | **0** | `orderHistory` duplicate dropped. |
| unindexed_foreign_keys | INFO | 73 | **67** | Six app indexes added (quotation→order lookup, order events, buyer/seller lists). Most remaining findings are in the legacy `agricoop` and `public` schemas or on rarely used audit/actor columns. |
| multiple_permissive_policies | WARN | 22 | 22 | Left as is by decision (low impact at current scale). |
| unused_index | INFO | 10 | 15 | The six new indexes have not been used yet because the database statistics were just reset by their creation; re-check after a few weeks of traffic. |

## Legacy schemas (left untouched, list for later)

- `public`: 11 tables with RLS on. `profiles` and `roles` are still read at runtime. The rest (`activity_logs`, `cooperatives`, `inventory`, `order_items`, `orders`, `products`, `quotation_items`, `quotations`, `transactions`) are old copies from before the `agricoop_app` schema.
- `agricoop`: 9 tables from an earlier version of the app.

Suggested later clean-up (needs its own reviewed migration and a backup): drop the unused legacy tables after confirming no code path reads them.
