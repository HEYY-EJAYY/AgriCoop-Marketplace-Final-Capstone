# AgriCoop feature matrix

Every feature per role, mapped to the manuscript ([`MANUSCRIPT_COMPLIANCE.md`](../MANUSCRIPT_COMPLIANCE.md) and [`docs/MANUSCRIPT_CHANGES.md`](MANUSCRIPT_CHANGES.md)), with where it lives in the code and which automated test covers it.

Roles in the code: `buyer`, `seller` (Farmer), `admin` (Cooperative Officer), `superadmin` (System Admin). Guests are signed-out visitors.

Test locations: unit/integration tests are in `server/*.test.ts` and `client/**/*.test.ts(x)` (`pnpm test`); database security proofs are in `server/dbHarness.rls.test.ts` (`pnpm db:test:rls`, local throwaway Postgres and the `DB RLS harness` GitHub workflow); production end-to-end specs are in `e2e-prod/` (`pnpm e2e`); local browser specs are in `e2e/`.

| Code | Meaning |
| --- | --- |
| **U** | Unit/integration test (vitest) |
| **R** | RLS harness (real Postgres, per-role JWT claims) |
| **E** | Production E2E (`e2e-prod/roles.spec.ts`, `realtime.spec.ts`, `paymongo.spec.ts`, `live.spec.ts`) |
| **L** | Local browser spec (`e2e/*.spec.ts`) |

## Guest (signed out)

| Feature | Manuscript | Code | Tests |
| --- | --- | --- | --- |
| Home, How It Works (`/`, `/about`) | Ch. 1.5 scope, Fig. 4-1 | `client/src/pages/Home.tsx`, `About.tsx` | L `hero-layout`, `public-nav-layout`; U `pageTitle` |
| Browse marketplace, search, category filter, price sort | Ch. 1.3 obj. 2 (price search and comparison) | `pages/Marketplace.tsx`, `marketplace.list` in `server/routers.ts` | U `marketplaceRules`, `marketplaceListImages`, `publicQueries`; R anon browse tests; L `marketplace-journeys` |
| Product page (server-rendered meta, images) | Fig. 4-3 | `pages/ProductDetails.tsx`, `server/_core/productPage.ts` | U `productPage`, `seo`, `ProductImage` |
| Cooperative page | Ch. 1.5 cooperative transparency | `pages/CooperativePage.tsx`, `cooperatives.bySlug` | L `coop-transparency-qr` |
| Sign up with Data Privacy Act consent, email confirmation | Ch. 3.5 (now also in-app consent) | `pages/Auth.tsx`, `auth.register`, `server/registration.ts` | U `registration`, `registrationInsertContract`, `privacyConsent`, `emailVerification`; R `registrationScope`; E roles test 2 (password rule) |
| Sign in, forgot password | Ch. 3.4 auth | `pages/Auth.tsx`, Supabase Auth | U `authIdentity`, `authSessionManager`, `credentials`; E all specs sign in |
| Privacy notice (`/privacy`) | Ch. 3.5 | `pages/Privacy.tsx` | L `privacy-consent` |
| Support page (guest view) | Fig. 4-9 | `pages/Support.tsx` | U `supportCategories` |
| 404 page | — | `pages/NotFound.tsx` | L `stage-fixes` |

## Buyer

| Feature | Manuscript | Code | Tests |
| --- | --- | --- | --- |
| Server-side cart (add, quantity, remove) | Ch. 1.3 obj. 3 | `cart.*` procedures, `client/src/pages/Checkout.tsx` | U `cart`, `checkoutCart`; E roles test 3 |
| Checkout per seller group, pickup/delivery, cash or QR | Table 3-5 (payments outside the platform) | `orders.create`, `Checkout.tsx` | U `checkoutCart`, `purchaseInvariant`, `orderIdempotency`, `Checkout.cashCopy`, `Checkout.deliveryAddress`; L `checkout-workflow`, `dialog-and-coop-address`; E roles test 3 |
| No duplicate orders on double-click | — | `clientRequestId` on `orders.create` | U `orderIdempotency`, `checkoutRequestIds`; E roles test 5 (double-click) |
| Pay Online (instant) through PayMongo QR Ph (toggle, off by default) | New module, see `docs/MANUSCRIPT_CHANGES.md` | `server/paymongo.ts`, `payments.startPaymongoCheckout`, `pages/PaymentReturn.tsx` | U `paymongo`, `paymongoWebhookRoute`; R webhook log test; E `paymongo.spec`, realtime case 6 |
| Upload payment proof (private bucket, type/size limits) | Table 3-5 | `payments.uploadProof`, `server/storage.ts` | U `paymentProofs`, `storage`, `paymentSecurity`; R storage policy tests |
| My Orders, order detail, timeline | Fig. 4-5 | `pages/Activity.tsx`, `pages/OrderDetail.tsx` | U `orderAccess`, `orderPartyPrivacy`, `orderArchive`; E roles test 3, realtime case 2 |
| Archive / delete own order threads | — | `orders.updateArchive` | U `orderArchive`; R archive isolation test |
| Request a quotation, accept/decline, order at quoted price once | Ch. 1.3 obj. 4 | `quotations.*` | U `quotationWorkflow`, `quotationSingleOrder`, `quotationArchive`; E roles test 5, realtime case 4 |
| Messages with sellers (per order or product) | Table 3-5 | `pages/Messages.tsx`, `conversations.*` | U `inboxAccess`, `messageInputTrim`; R realtime scope test; E realtime case 3 |
| Notifications bell, live badge | — | `NotificationBell` in `components/AgriShell.tsx` | U `NotificationQueryError`, `usePendingCounts`; E realtime case 2 (badge) |
| Live updates, 30 s fallback, connection-lost notice | New (realtime) | `lib/useRealtimeInvalidation.tsx`, `lib/realtimeTables.ts` | U `realtimeTables`, `staffFocusRefresh`; R realtime scope test; E `realtime.spec` |
| Support tickets and support chat | Fig. 4-9 | `pages/Support.tsx`, `supportTickets.*`, `server/_core/conversationStream.ts` | U `supportTickets`, `conversationStream`; R ticket owner reply test |
| Profile, photo, password, identity verification | Ch. 1.5 account approval | `pages/Profile.tsx`, `account.*` | U `profileImageUpload`, `accountVerification`, `profileVerificationWorkflow`; E roles test 2 |
| Report a cooperative QR code | — | `qrIssueReports` | U `adminPaymentOptions`; L `coop-transparency-qr` |

## Seller (Farmer)

| Feature | Manuscript | Code | Tests |
| --- | --- | --- | --- |
| Create, edit, archive, unarchive, soft-delete listings with photos | Ch. 1.3 obj. 1 | `products.*`, Seller Center in `pages/Dashboard.tsx` | U `listingLifecycle`, `productImages`, `listingCategoryField`; R product soft-delete tests; E realtime case 5 |
| Listing review before buyers see it | Ch. 1.5 | `admin.reviewProduct` | U `listingLifecycle`; L `officer-listing-cards`; E realtime case 5 |
| Per-listing stock, reservation by open orders | Ch. 1.3 obj. 3 | `server/marketplaceRules.ts` | U `marketplaceRules`, `purchaseInvariant`, `orderFulfillment` |
| Fulfillment queue (mark ready, availability response) | Fig. 4-6 | `orders.updateStatus` | U `orderFulfillment`, `orderAccess`; E roles test 4, realtime case 2 |
| Respond to quotations | Ch. 1.3 obj. 4 | `quotations.respond` | U `quotationWorkflow`; E roles test 5, realtime case 4 |
| Join a cooperative (association request) | Ch. 1.5 | `cooperativeAssociations.request` | U `cooperativeAssociations`; R association tests |
| Online payment opt-in per listing | Table 3-5 | `onlinePaymentEnabled` | U `paymentOptions` |
| Messages with buyers and the officer | Table 3-5 | `conversations.*` | E realtime case 3 |

## Cooperative Officer (`admin`)

| Feature | Manuscript | Code | Tests |
| --- | --- | --- | --- |
| Dashboard scoped to own cooperative | Ch. 1.5 cooperative oversight | `cooperativeAdmin.overview` | U `accessControl`, `notifyOfficerScope`, `part2Access`; R coop write/visibility tests |
| Approve orders, record cash, verify/reject proofs, refunds | Table 3-5 | `orders.updateStatus`, `payments.recordCashReceipt`, `payments.reviewProof`, `payments.recordRefund` | U `paymentFoundation`, `paymentRefunds`, `paymentProofs`; E roles test 4, realtime case 2 |
| Review listings | Ch. 1.5 | `admin.reviewProduct` | L `officer-listing-cards`; E realtime case 5 |
| Review seller identity and association requests | Ch. 1.5 | `account.reviewVerification`, `cooperativeAdmin.reviewAssociationRequest` | U `profileVerificationWorkflow`, `cooperativeAssociations`; R association review test |
| Payment options (cooperative QR) | Fig. 4-11 | `pages/PaymentOptions.tsx` | U `adminPaymentOptions`, `paymentOptions` |
| Support tickets | Fig. 4-9 | `pages/SupportTickets.tsx` | U `supportTickets`, `SupportTicketStatusSelect` |
| CSV reports | Ch. 1.3 obj. 5 | `pages/Reports.tsx`, `shared/reportCsv.ts` | U `reportCsv`; E roles test 6 (page loads) |
| Audit log (own cooperative) | Ch. 3.4 security | `pages/AuditLogs.tsx` | U `productionAccessAudit`; R audit writer tests; E roles test 4 |

## System Admin (`superadmin`)

| Feature | Manuscript | Code | Tests |
| --- | --- | --- | --- |
| All cooperatives, users, approvals, officer applications | Ch. 1.5 | `admin.*`, `officerApplications.*`, `components/OfficerApplicationsPanel.tsx` | U `coopAdminApplication`, `adminUserDelete`, `userSoftDelete`, `userCooperatives`; R officer application tests |
| Create/edit/soft-delete cooperatives (duplicate-name guard) | Ch. 1.5 | `cooperatives.*` | U `cooperativeNames`, `cooperativeSoftDelete` |
| System payment settings, PayMongo toggle (off by default) | New module | `systemPayment.*` | U `paymongo`, `paymentSecurity`; R toggle default test; E `paymongo.spec` |
| Audit logs (all) | Ch. 3.4 | `auditLogs.*` | U `productionAccessAudit`; E roles test 6 |
| Reports | Ch. 1.3 obj. 5 | `pages/Reports.tsx` | U `reportCsv`; E roles test 6 |

## Cross-cutting

| Feature | Code | Tests |
| --- | --- | --- |
| Server-side role checks on every tRPC procedure | `server/authz.ts`, `server/routers.ts` | U `trpcProcedureAccess`, `authz`, `part2SecurityProofs` |
| Row Level Security on every `agricoop_app` table | `supabase/migrations/` | R `dbHarness.rls.test.ts` (24 tests) |
| Realtime publication = client subscriptions (no `users`) | `supabase/migrations/*realtime*`, `lib/realtimeTables.ts` | U `realtimeTables`; R realtime scope test |
| Rate limiting (registration, email, messages, uploads) | `server/actionRateLimit.ts` | U `actionRateLimit` |
| Security headers and enforced CSP | `vercel.json`, `server/_core/app.ts` | U `securityHeaders`; E CSP listener in roles spec |
| Health endpoint | `/api/health` | U `health`; GitHub `uptime.yml`; UptimeRobot |
| Nightly encrypted backup | `.github/workflows/nightly-db-backup.yml` | Workflow runs (see `docs/OPERATIONS.md`) |
| Analytics (Vercel Web Analytics, Speed Insights), off unless enabled | `lib/vercelInsights.tsx` | U `vercelInsights` |
