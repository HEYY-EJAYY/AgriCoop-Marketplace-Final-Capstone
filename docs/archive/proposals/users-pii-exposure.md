# PROPOSAL: limit who can read other users' email and contact details

Status: **realtime change APPLIED to production on 2026-12-05 00:20 UTC** as migration
`20261205002059_realtime_drop_users.sql` (pre-approved in WORK-ORDER-01 amendment 2).
The column-level follow-up below is still a proposal. Original status line: nothing in this file had been run against any
database. The SQL below lives outside `supabase/migrations/` on purpose so the
test harness and `db:push` never pick it up.

## What I found (Dec 5, 2026, local harness with every migration applied)

1. `authenticated` has `SELECT` on **every column** of `agricoop_app.users`,
   including `email`, `phone`, `contactNumber`, `address`, `birthdate`,
   `verificationNote` and `openId`. Row-level security decides *which rows*, but
   it cannot hide columns.
2. Two SELECT policies make other people's rows readable to ordinary buyers and sellers:
   - `agricoop_mkt_users_counterparty_select`: anyone you have an order or a
     quotation with.
   - `agricoop_mkt_users_staff_select`, third branch: **every approved
     seller, officer and system admin is readable by every signed-in user**
     (the branch exists so marketplace queries can join the seller's name).
3. `agricoop_app.users` is in the `supabase_realtime` publication
   (`20261120170000_notifications_realtime_messaging_fixes.sql`). Realtime sends
   the whole row to any subscriber whose RLS allows the row. The anon key is
   public, so a signed-in buyer can open their own Realtime channel on
   `agricoop_app.users` and get the full row (email, phone, address, birthdate) of
   any approved seller or officer whenever that row changes, for example when
   `lastSignedIn` is updated at login.

## What I already changed in app code (no database change)

- `orders.byId` no longer returns the counterparty's email to a buyer or seller
  (`redactCounterpartyEmails` in `server/orderAccess.ts`). Officers and admins
  still get it.
- The app's own Realtime subscription to `users` is filtered to the signed-in
  user's own row for buyers and sellers (originally `realtimeRowFilter` in `client/src/lib/realtimeFilters.ts`, used by
  `client/src/lib/useRealtimeInvalidation.tsx`).

These close the leaks the **app** caused. They do **not** stop someone who
writes their own Realtime client (point 3). That needs a database change.

## Proposed database change (needs your approval)

Smallest change that closes point 3. It does not change any RLS policy or grant:

```sql
-- Stop streaming full users rows over Realtime.
ALTER PUBLICATION supabase_realtime DROP TABLE agricoop_app.users;
```

Effect: officer/admin dashboards stop live-refreshing when a user row
changes. As applied, they refresh after every mutation, on navigation once data is older than 60 s, and on window focus (added in the same commit as the migration, because the app sets `refetchOnWindowFocus: false` globally). The app no longer subscribes to `users` at all.
A buyer whose account is approved still gets the approval
notification through `notifications`, which stays published.

To roll back: `ALTER PUBLICATION supabase_realtime ADD TABLE agricoop_app.users;`

## Bigger follow-up (decide later, not urgent for the defense)

Points 1 and 2 still let server queries running as `authenticated` read
other users' contact columns. Today no buyer/seller endpoint returns them after
the change above, so this matters only if `agricoop_app` is exposed through the
Supabase Data API (PostgREST). `docs/PRODUCTION_SQL_RELEASE_PLAN.md` says that
setting was never verified. Please check **Supabase Dashboard → Project
Settings → Data API → Exposed schemas**. If `agricoop_app` is listed, tell me
and I'll draft a column-level fix (move contact columns behind a
`SECURITY DEFINER` function used only by self/staff paths).
