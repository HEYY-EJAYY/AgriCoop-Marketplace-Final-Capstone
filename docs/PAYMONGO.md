# Pay Online (instant): PayMongo QR Ph

Buyers can pay by scanning a **QR Ph** code with GCash, Maya, GoTyme or any bank app. PayMongo
tells AgriCoop when the money arrives, and the order is marked paid automatically. No receipt
upload, no officer verification step.

The feature is **off by default**. It appears at checkout only when both are true:

1. A SuperAdmin ticks **Pay Online (instant) with PayMongo QR Ph** in Dashboard → Settings
   (`systemPaymentSettings.paymongoEnabled`), and
2. the server has `PAYMONGO_SECRET_KEY` (an `sk_test_…` or `sk_live_…` key).

Listings with online payment switched off never offer it. It works for pickup and delivery.
The older manual QR + receipt method ("Online Payment") and cash methods are unchanged.

## How it works

```
Buyer: Checkout → "Place order and pay"
  │  orders.create (paymentMethod "online_auto"; order, payment, transaction all "pending")
  │  payments.startPaymongoCheckout({ orderIds })  ── POST api.paymongo.com/v1/checkout_sessions
  │      one session for every online_auto order of that checkout, payment_method_types ["qrph"]
  ▼
PayMongo hosted page shows the QR Ph code → buyer pays in their app
  │
  ├─► PayMongo → POST /api/webhooks/paymongo   (signed "checkout_session.payment.paid")
  │       verify HMAC → idempotency row → amount + session check → mark paid in one transaction
  │
  └─► Buyer's browser → /payment/return?ref=<reference>
          polls payments.paymongoStatus every 3 s (up to 2 min) → toast → /orders/<id>
```

Only the signed webhook can mark an order paid. The return page only reads status.

| Piece | File |
| --- | --- |
| Payment method rules, label, helper text | `shared/paymentMethods.ts` (`online_auto`) |
| Toggle + key check | `server/systemPayment.ts` (`paymongoReady`, `isPaymongoKeyConfigured`) |
| Session creation, signature check, webhook logic | `server/paymongo.ts` |
| Webhook route (raw body, before `express.json()`) | `server/_core/paymongoWebhook.ts`, mounted in `server/_core/app.ts` and `server/_core/index.ts` |
| tRPC procedures | `payments.startPaymongoCheckout`, `payments.paymongoStatus` in `server/routers.ts` |
| Checkout card | `client/src/pages/Checkout.tsx` |
| Return page | `client/src/pages/PaymentReturn.tsx` (`/payment/return`) |
| Pay now button | `client/src/pages/OrderDetail.tsx` |
| Admin toggle, refund note | `client/src/pages/Dashboard.tsx`, `client/src/components/AdminRefundManagement.tsx` |
| Database | `supabase/migrations/20261215000000_paymongo_auto_payment.sql` |

### Order and payment states

| Moment | `orders.paymentStatus` | `transactions.status` | `payments.status` | attempt |
| --- | --- | --- | --- | --- |
| Order placed | `pending` | `pending` | `pending` | — |
| Session started | `pending` | `pending` | `pending` | `pending` (externalId `cs_…`) |
| Started again after 30 min, or for a different set of orders | `pending` | `pending` | `pending` | old → `expired`, new `pending` |
| `checkout_session.payment.paid` (amount and session match) | `paid` | `paid` | `verified` (paidAt, verifiedAt, paymentReference `pay_…`, verifiedByUserId null) | `approved` |
| `payment.failed` | `pending` | `pending` | `pending` | `failed` (buyer can try again) |

While unpaid: the seller is told **not** to prepare the order, cannot mark it ready, and officers
can approve or cancel it as usual. "Record cash received" never appears for these orders.
After payment: buyer, seller and the cooperative's officers are notified, and the order
continues through the normal ready → complete flow.

### Webhook safety

- Header `Paymongo-Signature: t=…,te=…,li=…`. HMAC-SHA256 over `"<t>.<raw body>"` with
  `PAYMONGO_WEBHOOK_SECRET`; `te` is checked for test-mode events and `li` for live ones;
  constant-time comparison; timestamps older than 5 minutes are refused.
- Missing/malformed header → 400; bad or stale signature → 401; nothing is written.
- A server running with an `sk_live_` key refuses `livemode:false` events (so test events and
  the simulator can never mark a real order paid).
- Every event id is stored in `paymentWebhookEvents`; a redelivery answers 200 `duplicate`.
- The paid amount must equal the sum of the orders' `totalCents` and the session id must match
  the stored attempt. Otherwise nothing is marked paid, a `paymongo_amount_mismatch` payment
  event is logged, and the cooperative's officers are notified to check the dashboard.
- Processing errors answer 500 so PayMongo retries; the idempotency row rolls back with them.
- The webhook has no user session. It runs as the server's database connection role, but only
  after the signature check.

### Database

Migration `20261215000000_paymongo_auto_payment.sql` (additive only):

- `systemPaymentSettings.paymongoEnabled boolean not null default false`
- `paymentWebhookEvents(id text pk, type, receivedAt)`: RLS on, staff read-only, no buyer/anon access.
- `paymentAttempts` (declared in Drizzle earlier but never created): RLS on, staff read-only,
  written only by the server; indexes on `referenceNumber`, `externalId`.

## Setting it up

1. **PayMongo account.** Individual account, **test keys only** until the cooperative's business
   registration is confirmed (PayMongo deactivates unverified individual accounts after
   Jan 29 2027). In the dashboard, only QR Ph needs to be active.
2. **Keys → Vercel, Production only.** `PAYMONGO_SECRET_KEY` (sk_test_…) and, after step 4,
   `PAYMONGO_WEBHOOK_SECRET` (whsk_…). Never in Preview or Development, never in the repo.
3. **Deploy**, so `/api/webhooks/paymongo` is live.
4. **Register the webhook** (prints no secrets):

   ```bash
   PAYMONGO_SECRET_KEY=sk_test_… node scripts/paymongo-webhook.mjs create \
     --url https://<production host>/api/webhooks/paymongo --secret-file <path outside the repo>
   node scripts/paymongo-webhook.mjs list
   node scripts/paymongo-webhook.mjs disable --id hook_…
   ```

   Put the secret from the file into `PAYMONGO_WEBHOOK_SECRET` (Production) and delete the file.
   Redeploy so the function picks it up.
5. **Switch it on** in Dashboard → Settings when you want buyers to see it. Switch it off the
   same way; open sessions can still complete and will still be marked paid.

## Demo without paying: the signed simulator

Never pay a test QR code. To show the "paid" path, send the same signed webhook PayMongo would:

```bash
# Local QA stack
PAYMONGO_WEBHOOK_SECRET=<the server's secret> node scripts/paymongo-simulate.mjs \
  --reference <reference from /payment/return?ref=…> --event paid --url http://localhost:3100 --env-file .env.qa
# Failure path
… --event failed
```

The simulator reads the session id and total for that reference from `DATABASE_URL`
(read-only), or takes `--session cs_… --amount <centavos>`. It signs with `te=` and
`livemode:false`, so it is refused by a server using a live key. It needs the real webhook
secret; there is no bypass in the server.

## Refunds

AgriCoop does not call PayMongo's refund API. An officer:

1. refunds the payment in the PayMongo dashboard (Payments → the `pay_…` reference shown on the
   order → Refund), then
2. records it in AgriCoop under **Refund management** (record → mark pending → completed, using
   PayMongo's refund id as the confirmation). The usual rule applies: a paid order can be
   cancelled only after it is fully refunded.

If a payment arrives for an order that was already cancelled, officers get a
"Refund needed" notification.

## Tests

- `server/paymongo.test.ts`: signature cases (valid te/li, tampered body, wrong secret, stale,
  missing header, live key vs test event), idempotency, amount and session mismatch, failed
  payments, session creation body, rejections, session reuse, timeouts, availability matrix.
- `server/paymongoWebhookRoute.test.ts`: the route reads the raw bytes and rejects unsigned or
  re-serialized bodies without touching the database.
- `server/dbHarness.rls.test.ts` (`pnpm db:test:rls`): `paymentWebhookEvents` and
  `paymentAttempts` have no anon/buyer access and the toggle defaults off.
- Local QA flow (20 checks, mock PayMongo on :4599): toggle, checkout card, redirect, pending
  states, seller blocked until paid, Pay now reuse, bad signatures, simulated paid/failed,
  duplicate, return page, mismatch, cancel, toggle off.
- `e2e-prod/paymongo.spec.ts` (`pnpm e2e`, runs only with `E2E_PAYMONGO=1` and
  `PAYMONGO_WEBHOOK_SECRET`): SuperAdmin switches the option on → buyer places an `online_auto`
  order → **Pay now** opens PayMongo's hosted page (nothing is paid) → the signed simulator sends
  "paid" → `/payment/return` lands on the order showing Paid → cleanup records the refund, cancels
  the order and restores the toggle. Local QA run: 11/11.

## Going live (real payments)

Do this only when the cooperative is ready to accept real QR Ph payments.

1. **Deadline: Jan 29 2027.** PayMongo deactivates unverified *individual* accounts after that date. Either upgrade the current account or, better, have the cooperative open its own **business** account at https://dashboard.paymongo.com (business registration documents, bank account for payouts). Accounts cannot be transferred (`docs/OWNERSHIP_TRANSFER.md`).
2. In the PayMongo dashboard, finish activation and make sure **QR Ph** is enabled for live payments. Fee: about 1.34–1.5% per successful payment plus VAT on the fee (https://www.paymongo.com/pricing).
3. Create the **live** webhook with `scripts/paymongo-webhook.mjs create` using the live secret key (`sk_live_…`), pointing at `https://agricoop-marketplace-final-capstone.vercel.app/api/webhooks/paymongo` (or the cooperative's own domain).
4. In Vercel → Settings → Environment Variables (**Production only**), replace `PAYMONGO_SECRET_KEY` with `sk_live_…` and `PAYMONGO_WEBHOOK_SECRET` with the live `whsk_…`. Redeploy.
5. Make one small real payment (₱1–₱20) end to end, confirm the order shows **Paid**, then refund it in the PayMongo dashboard and record the refund in AgriCoop.
6. SuperAdmin → Settings → switch **Pay Online (instant)** on. The simulator (`scripts/paymongo-simulate.mjs`) only works with test keys; never use it against live keys.
7. To stop taking online payments at any time, switch the toggle off. Open sessions can still complete and will still be marked paid.
