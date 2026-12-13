# Realtime (live updates)

AgriCoop updates open pages without a reload: a new order appears on the seller's and officer's dashboards, a status change appears on the buyer's order page, chat messages and notification badges arrive live.

## Architecture

```
 Browser (signed in)                         Supabase                               Vercel function
 ───────────────────                         ────────                               ───────────────
 RealtimeInvalidator  ── websocket ───────▶  Realtime (postgres_changes)
   one channel per user,                       │  reads the WAL of tables in the
   16 table subscriptions                      │  `supabase_realtime` publication,
        ▲                                      │  checks each row against RLS with
        │ event: {table, type}                 │  the subscriber's JWT
        │                                      ▼
   invalidate the tRPC queries  ──────── HTTPS ───────────────────────────────▶  tRPC refetch (RLS again)
   mapped to that table
```

- **The event carries no data the client uses.** The client only learns "table X changed" and refetches through tRPC, which applies the server's role checks and RLS again. A leaked event could at most reveal a row the subscriber is already allowed to read.
- **Code:** `client/src/lib/useRealtimeInvalidation.tsx` (subscription, status, fallback, connection-lost notice), `client/src/lib/realtimeTables.ts` (table → queries map, status rules).
- **What users see:** no badge in the header. If the socket is not live for more than **30 s** (reconnecting or offline), a small non-blocking toast **"Connection lost — retrying…"** appears at the bottom centre (above the phone bottom bar, never over header buttons) and disappears on reconnect. For tests and debugging the state is mirrored on `<html data-realtime-status>` (`connecting`, `live`, `reconnecting`, `offline`, `idle`).

## Tables

The publication must contain exactly the keys of `REALTIME_TABLE_QUERIES` (a unit test replays every migration to check this):

`notifications`, `orders`, `orderHistory`, `orderEvents`, `transactions`, `paymentProofs`, `payments`, `supportTickets`, `supportTicketMessages`, `cooperativeAssociationRequests`, `conversations`, `conversationMessages`, `threadStates`, `quotations`, `products`, `cooperatives`.

Not published, on purpose:

| Table | Why | How it still refreshes |
| --- | --- | --- |
| `users` | Full rows carry contact details (migration `20261205002059_realtime_drop_users`) | Notifications, window focus for staff, 30 s fallback |
| `profileVerificationSubmissions`, `cooperativeAdminApplications` | Not readable as whole rows by the `authenticated` role, so Realtime could not authorize events | Window focus for staff, notifications, 30 s fallback |

Check on production:

```sql
select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by 1;
```

## Security model

1. Supabase Realtime evaluates each change against the table's RLS `SELECT` policy using the subscriber's JWT (`auth.uid()` → `agricoop_app.current_app_user_id()`). A buyer only receives events for their own orders, messages, notifications and tickets; an officer for their own cooperative; the System Admin for everything.
2. Proof: `server/dbHarness.rls.test.ts`, test "publishes realtime tables without users and scopes every published table to the subscriber". It creates two buyers and a seller, writes an order, payment, notification, conversation, message and ticket for each buyer, then reads every table as each buyer under `role authenticated` with their JWT claims: each buyer sees only their own row. Run with `pnpm db:test:rls` (local) or the `DB RLS harness` GitHub workflow.
3. Known Supabase behaviour: for `DELETE` events RLS cannot be checked (the row is gone), so only the primary key of a deleted row is sent. The client ignores the payload, and AgriCoop soft-deletes almost everything.

## Reconnect, reconcile and fallback

- supabase-js reconnects the socket with backoff and rejoins the channel. Every `SUBSCRIBED` (first join and each rejoin) invalidates every mapped query, so changes missed while disconnected are fetched.
- While the status is not `Live` (connecting, reconnecting, offline) and the tab is visible, every mapped query is invalidated every **30 s** (`REALTIME_FALLBACK_POLL_MS`).
- Chat pages poll messages every 5 s while not live, 30 s while live.
- Going offline/online in the browser updates the status immediately; the toast follows the 30 s rule above.

## Support chat SSE (`/api/conversations/:id/stream`)

The support page also opens a server-sent-events stream. On Vercel it is a best-effort extra, not the primary transport:

- The broker is in-process (`server/realtime.ts`). Each Vercel function instance has its own, so a message sent through another instance is not pushed on this stream. Supabase Realtime (`conversationMessages` is published) delivers it instead.
- Functions are capped at 30 s (`vercel.json`). The stream ends itself after **25 s** with `event: rotate` (`conversationStreamMaxMs`), so it is never killed mid-read; the client reconnects after 1 s. On a long-lived Node server there is no cap.
- If the stream fails, the client retries with exponential backoff (1 s → 30 s) and Realtime plus polling keep the thread current.

## Free-tier limits (Supabase)

| Limit (free plan) | AgriCoop usage |
| --- | --- |
| ~200 concurrent Realtime connections | One socket per signed-in tab. Fine for a cooperative pilot; Pro raises it to 500. |
| ~2 million Realtime messages per month | Each row change produces one message per subscriber allowed to see it. |
| Project pauses after 1 week without activity | The uptime monitor and nightly backup keep it active. |

Check current figures at https://supabase.com/pricing.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| "Connection lost — retrying…" keeps showing | Browser console for websocket errors; CSP must allow `wss://*.supabase.co` (it does in `vercel.json`); Supabase dashboard → Realtime → Inspector. |
| Socket live (`data-realtime-status="live"`) but one screen never updates | Is its table in the publication (SQL above)? Is the query listed for that table in `realtimeTables.ts`? |
| Updates arrive for staff but not a buyer | RLS: run the harness; check the row's `buyerId`/`cooperativeId`. |
| Everything slow (~30 s) | Socket not live, so the fallback poll is doing the work; see first row. |
| Measuring | `pnpm e2e e2e-prod/realtime.spec.ts` writes `e2e-results/realtime-summary.json` with per-case latency. |
