# Architecture

## Diagram

```mermaid
flowchart LR
  subgraph Browser
    SPA["React 19 SPA (Vite)<br/>client/"]
  end
  subgraph Vercel["Vercel (region sin1)"]
    CDN["Static assets + index.html<br/>security headers, CSP"]
    FN["One serverless function<br/>Express + tRPC (api/index.ts → server/)"]
    IMG["Image Optimization<br/>/_vercel/image"]
    VA["Web Analytics / Speed Insights<br/>(off until enabled)"]
  end
  subgraph Supabase["Supabase (production project)"]
    AUTH["Auth<br/>(email + password, SMTP via Brevo)"]
    PG["Postgres<br/>schema agricoop_app, RLS on every table"]
    RT["Realtime<br/>postgres_changes"]
    ST["Storage<br/>public: product-images, avatars<br/>private: payment proofs, IDs, QR codes"]
  end
  PM["PayMongo<br/>QR Ph checkout (test mode)"]
  GH["GitHub Actions<br/>CI, RLS harness, secret scan,<br/>nightly backup, uptime, E2E"]
  UR["UptimeRobot<br/>5-minute checks"]

  SPA -- "HTML/JS/CSS" --> CDN
  SPA -- "tRPC over HTTPS (Bearer JWT)" --> FN
  SPA -- "sign in / sign up" --> AUTH
  SPA -- "websocket (JWT)" --> RT
  SPA -- "listing photos" --> IMG --> ST
  FN -- "SQL as the caller (RLS)" --> PG
  FN -- "signed URLs, uploads" --> ST
  FN -- "create checkout session" --> PM
  PM -- "signed webhook /api/webhooks/paymongo" --> FN
  PG --> RT
  GH -- "pg_dump (encrypted artifact)" --> PG
  UR -- "GET / and /api/health" --> CDN
```

## Request and data flow

1. **Page load.** Vercel serves `index.html` and hashed assets (immutable cache). `/products/:id` is rendered by the function first so the page has the product's title, description, Open Graph tags and an image preload (`server/_core/productPage.ts`).
2. **Sign-in.** Supabase Auth issues a JWT in the browser. Every tRPC call sends it as `Authorization: Bearer`.
3. **API call.** `server/_core/context.ts` verifies the JWT with Supabase and maps it to an `agricoop_app.users` row. `server/db.ts` (`withRequestDatabaseScope`) runs the whole request in one Postgres transaction with `role authenticated` and the caller's JWT claims, so **RLS is the final access check** even if a procedure forgot one. Procedures also check roles in code (`server/authz.ts`).
4. **Writes that must stay consistent** (orders, stock, payments, quotations) use row locks inside that transaction; order creation is idempotent through `clientRequestId`.
5. **Audit.** Sensitive actions call a `SECURITY DEFINER` writer that only the server scope can use (`agricoop_app.write_audit_log`); see `docs/DATABASE.md`.
6. **Files.** Public listing photos are served straight from Storage (through Vercel Image Optimization on production). Payment proofs, ID documents and QR codes are in private buckets and only reachable through short-lived signed URLs the server creates after an access check.

## Realtime

Supabase Realtime pushes "table changed" events (RLS-filtered per subscriber); the client invalidates the matching tRPC queries and refetches. There is a 30 s polling fallback, and a small "Connection lost — retrying…" notice if the connection stays down for more than 30 s. Details: [`docs/REALTIME.md`](REALTIME.md).

## Payments

| Method | How money moves | What the app records |
| --- | --- | --- |
| Cash on pickup / delivery | Face to face | Officer records the cash receipt; order becomes paid |
| QR (cooperative or seller GCash/Maya QR) | Buyer scans a QR outside the app | Buyer uploads a receipt image (private bucket); officer verifies or rejects with a note |
| Pay Online (instant), PayMongo QR Ph | PayMongo hosted checkout | Signed webhook marks the orders paid; return page flips to Paid live. Off by default (SuperAdmin toggle). See [`docs/PAYMONGO.md`](PAYMONGO.md). |

Refunds are recorded by officers (amount, reference, status); no money is moved by the app.

## Environments

| Environment | Web | Database | Notes |
| --- | --- | --- | --- |
| Production | `main` → https://agricoop-marketplace-final-capstone.vercel.app | Supabase `adxprwseqawqrwuijata` | Auto-deploy on merge |
| Preview | every other branch / PR → `*-ejay5.vercel.app` | None: previews get no Supabase or database keys (a staging project can be added, see `KNOWN_LIMITATIONS.md` #2) | Never touches production |
| Local | `pnpm dev` | `.env.local` (points at production, so never run seeds/resets) or the local QA stack | Use the QA stack for destructive tests |
| CI | GitHub Actions | Throwaway Postgres service container | RLS harness, unit tests, secret scan |

## Code map

| Path | What |
| --- | --- |
| `client/src/pages/` | One file per route (`Dashboard.tsx` holds the four role workspaces) |
| `client/src/components/AgriShell.tsx` | Header, navigation, notification bell |
| `client/src/lib/` | tRPC client, auth session, realtime, images, helpers |
| `server/routers.ts`, `server/part2Routers.ts` | All tRPC procedures |
| `server/_core/` | Express app, context, product page, SSE stream, PayMongo webhook route |
| `shared/` | Code used by both sides (validation, labels, CSV, payment rules) |
| `drizzle/pg-schema.ts` | Table definitions (the runtime schema) |
| `supabase/migrations/` | SQL migrations: grants, RLS policies, functions, publication |
| `e2e-prod/` | Production end-to-end specs; `e2e/` local browser specs |
| `scripts/` | Seeds (local only), backups, PayMongo tools, setup scripts |
