# Known limitations

Honest list as of 13 December 2026. Each item says what it means for users and what would fix it.

1. **Free hosting plans.** Vercel Hobby is for non-commercial use, and Supabase Free pauses a project after a week without traffic and caps the database at 500 MB. Fine for the capstone and a pilot; switch to Vercel Pro and Supabase Pro before real commercial use (`docs/COSTS_AND_LIMITS.md`).
2. **No staging database.** Preview deployments have no production keys or database access, so they can never touch production, but they cannot run the app's API either. A staging project was not created: wiring it into Vercel Preview means moving its service-role key and database URL into Vercel, which needs either two short-lived access tokens (declined for this handover) or the agent handling those secrets (not allowed). Supabase's built-in branching would do it automatically but is a paid feature. To add staging later (about 10 minutes): create a Supabase and a Vercel access token and run `pwsh -File scripts/handover/setup-services.ps1 -SkipEmail`. Until then, test risky changes on the local QA stack (`README.md`).
3. **External uptime monitor not set up.** Needs an UptimeRobot account (settings in `docs/OPERATIONS.md`). The GitHub "Uptime check" runs as a backup, but GitHub throttles it to a few runs a day.
4. **Mobile load time (Lighthouse, simulated slow 4G + slow CPU) is above the 2.5 s target.** Measured on production on 13 Dec 2026 (`docs/qa/lighthouse/final-2026-12-13/`):

   | Page | Mobile LCP (simulated) | Mobile LCP (same run, unthrottled) | Desktop LCP |
   | --- | --- | --- | --- |
   | Home | 3.68 s | 1.52 s | 1.54 s |
   | Marketplace | 4.52 s | 0.99 s | 1.95 s |
   | Product | 5.07 s | 1.17 s | 1.41 s |

   **Why 2.5 s needs server (or build-time) rendering:** AgriCoop is a client-rendered app. On a phone the browser must download and run about 200 kB of compressed JavaScript before it can paint the main heading or listing photos, and that alone takes about 2–3 s on a simulated slow 4G connection with a 4× slower CPU. Smaller images and code splitting are already done (photos went from 126 kB to 17 kB; the first bundle shrank by 13 kB). The remaining step is to send ready-made HTML for the public pages. A tested prototype (prerendering Home/About/Privacy/Terms at build time and hydrating them) cut home-page first paint from about 3.4 s to 2.9 s on a preview. It was not shipped because the owner decided against rebuilding the public pages this late. Real visitors on 4G or Wi-Fi see the main content in about 1–1.5 s (unthrottled column; Speed Insights shows real-user numbers over time).
5. **Public catalogue is cached up to ~2.5 minutes.** A newly approved listing reaches signed-out visitors after a refresh within ~2.5 minutes (edge cache); signed-in staff see it live.
6. **Realtime limits.** Supabase Free allows about 200 simultaneous live connections. Above that, pages fall back to refreshing every 30 seconds. The support-chat stream (SSE) is best-effort on Vercel; chat still arrives through Realtime and polling. A new order reaches the officer's dashboard in about 5 s (other live updates take 1–2 s), because the officer view reloads the full cooperative overview.
7. **Pay Online (instant) is test mode only.** It uses PayMongo test keys; going live needs a verified PayMongo business account before Jan 29 2027 (`docs/PAYMONGO.md`). The module is off by default.
8. **Legal text not lawyer-reviewed.** The Privacy notice and Terms of use were written by the project team against RA 10173; have them reviewed before commercial launch.
9. **Load capacity.** Tested at 50 concurrent users for 2 minutes: 0% errors, p95 under 0.9 s. Not tested beyond that on the free plans.
10. **Storage files are not in the nightly backup.** Photos, receipts and IDs stay in Supabase Storage; download buckets manually if an offline copy is needed.
11. **Test records remain in production.** Cancelled and refunded `E2E TEST …` orders and archived quotations from automated runs are kept on purpose: they are part of the audit trail (order events, payment events) and are hidden from active lists.
12. **Dashboard code size.** `client/src/pages/Dashboard.tsx` holds four role workspaces in one large file; it works but is harder to change.
