# AgriCoop Manuscript Compliance

**Compared:** `manuscript.txt` (local copy of the final manuscript, Chapters 1–5 and references) against branch `finish/agricoop-complete` after the final quality pass (December 2026).
**Status key:** **Met** = implemented and checked as described below · **Partial** = implemented but part of the claim is unverified or narrower · **Missing** = not in the build · **Different** = the build works differently from the manuscript text.

Nothing here adds or removes features to force a match. Differences are listed at the end for the author to decide.

## How each status was checked

- *Code*: read in the source on this branch.
- *Unit tests*: `pnpm test`, 88 files, 547 passing, 22 skipped (the skipped ones are the Docker RLS harness).
- *Public browser checks*: Playwright against a local production build, signed out only, at 360/375/768/1280/1920 px (Chromium).
- *Database (read-only)*: queries against the shared Supabase project, including rolled-back per-role visibility checks.
- Not done: signed-in end-to-end runs for any role (no test credentials available; Playwright's signed-in specs skip without `QA8_*`), Firefox/WebKit, the Docker RLS harness.

## Objectives and scope (Ch. 1.3, 1.5)

| Manuscript requirement | What exists in the build | Status | Evidence |
|---|---|---|---|
| Four roles: Buyer, Seller/Farmer, Cooperative Officer, System Admin | Roles `buyer`, `seller`, `admin` (Cooperative Officer), `superadmin` (System Admin); one sign-in page, role assigned at registration and approved by staff | Met | Code; DB has accounts in all four roles |
| Account approval and cooperative affiliation | Seller and officer approval, cooperative association requests, officer applications with ID upload | Met (code) / signed-in flow not re-run | Code, unit tests |
| Product listings | Create, edit, archive, unarchive, soft delete; verification queue; hide | Met (code) | Code, unit tests |
| Price search and comparison | Marketplace text search, category filter, price sort | Met | Public browser check |
| Quotation requests and responses | Buyer request, seller quote/decline, archive | Met (code) | Unit tests (`quotationWorkflow`, `quotationArchive`) |
| Per-listing inventory | Open orders reserve stock; stock is deducted on completion | Met (code) | `marketplaceRules.availableStockAfterReservations`, unit tests |
| Seller-group checkout (regular and bulk) | Cart grouped by seller; one order per seller group | Met (code) | Unit tests (`checkoutCart`, `purchaseInvariant`) |
| Order events and transaction records | `orderEvents`, `orderHistory`, `transactions` tables written in DB transactions | Partial | Code; end-to-end agreement with reports not re-run |
| Cooperative oversight | Officer data scoped to own cooperative | Met | Code, unit tests, rolled-back DB role check (officer sees 1 of 14 orders, 28 of 127 audit entries) |
| CSV reports | Sales, inventory, quotation, transaction CSV exports | Partial | Code, CSV unit tests; deployed report contents not re-checked signed in |
| Authentication, role restrictions, cooperative boundaries | Server-side role checks on every protected procedure; RLS in Postgres | Met (code) / Partial (DB proof) | Unit tests; Docker RLS harness **not run** |
| SUS usability assessment | Outside the software | n/a | — |

## Payments (Ch. 1.5, Table 3-5)

| Manuscript statement | Build | Status |
|---|---|---|
| Settlement happens through external channels, not inside the platform | No payment gateway dependency. Buyers pay by cash/face-to-face or by scanning a cooperative's or seller's QR code (e.g. GCash) outside the app | Met |
| Records eligible payment evidence and order status | Buyers upload payment-proof images (private bucket, JPEG/PNG/WebP, 5 MB); officers verify or reject with a required note; officers record cash receipts; refunds are recorded | Met (code) |
| Direct payment processing excluded | No card or wallet processing in code | Met |
| Fig. 4-11: payment configuration with GCash | Payment-options screen for officers/System Admin; QR report-and-hide flow | Met (code) |

## Tech stack (Ch. 3.4.3, Table 3-5)

| Manuscript | Installed in this build | Status |
|---|---|---|
| React 19.2.1, Vite 7.1.9, Wouter 3.7.1, Tailwind CSS 4.1.14 | Same versions | Met |
| Express 4.21.2, tRPC 11.6.0 | Same versions | Met |
| Drizzle ORM 0.44.6, postgres-js 3.4.9, Supabase client 2.116.0 | Same versions | Met |
| Node.js 22.x, pnpm 10.4.1 | Manifest unchanged; Vercel builds on Node 22.x | Met |
| Vercel hosting; Supabase Auth, PostgreSQL, Storage | Same | Met |

## Differences for the author to decide

1. **Data dictionary size (Ch. 3, design section).** The manuscript says 31 tables and 342 columns. `drizzle/pg-schema.ts` declares about 30 tables; the live `agricoop_app` schema has 29 tables and 352 columns. Either update the figure or note that it describes an earlier build.
2. **Message updates (Table 3-5).** The manuscript says messages and the thread list poll at different intervals. They still poll (15 s), and the app also listens to Supabase Realtime and refreshes on database changes.
3. **Automated test count (Ch. 3.4.4–3.4.5, 4.1, 4.3).** The manuscript reports 50 tests from the October addendum and says the full local suite was blocked. On this branch the full suite runs: 88 files, 547 passing, 22 skipped.
4. **Privacy notice and sign-up consent (Ch. 3.5).** Chapter 3.5 covers ethics for the evaluation, not the app. The app now has a **draft** privacy notice (`/privacy`) and a required consent checkbox at sign-up, added in this pass and awaiting the author's review. Consent is checked in the browser only; it is not yet stored with a timestamp.
5. **Accessibility.** The manuscript does not claim WCAG conformance. This pass fixed zoom blocking, text contrast and small targets on public pages; signed-in pages were not audited.
6. **Sample data.** The deployed catalog's 20 listings all belong to one account named "Marketplace Seller", and the cooperative is described as a "defense-demo cooperative". A footer notice now says listings may be sample data. Figure 4-3 already calls them "test listings".

## ISO/IEC 25010:2023 (cited in the references)

The manuscript cites ISO/IEC 25010 but does not report measurements against it. The table maps the build's evidence to each product-quality characteristic. It is an assessment aid, not a conformance claim.

| Characteristic | Evidence in this build | Gaps |
|---|---|---|
| Functional suitability | Feature set above; 547 unit tests | Signed-in end-to-end runs not done |
| Performance efficiency | Public pages load in about 0.5–2 s locally, marketplace about 4.5 s to network idle; route-level code splitting | No load or concurrency testing; main bundle ~730 kB (splitting further crashed production before) |
| Compatibility | Runs in a browser; Vercel + Supabase services | Only Chromium checked |
| Interaction capability (usability) | SUS 72.75 reported in Ch. 4.4; responsive layouts with no horizontal overflow at 360–1920 px; axe WCAG A/AA clean on public pages | Signed-in pages not audited for accessibility |
| Reliability | DB transactions and row locks on order, payment and stock changes; error states on pages | No availability or recovery measurements |
| Security | Server-side role and ownership checks; RLS; private storage buckets with type/size limits; security headers; counterparty emails no longer sent to buyers/sellers | 62 known dependency vulnerabilities pending upgrade; rate limiting covers only registration and email sends |
| Maintainability | TypeScript, typed tRPC API, migration files matched to production history | Several overlapping RLS policies; large `Dashboard.tsx` |
| Flexibility (portability) | Standard Node/Postgres stack | Tied to Supabase Auth/Storage |
| Safety | Not applicable in the safety-critical sense | — |
