# Known limitations

Honest list as of 12 December 2026. Each item says what it means for users and what would fix it.

1. **Free hosting plans.** Vercel Hobby is for non-commercial use, and Supabase Free pauses a project after a week without traffic and caps the database at 500 MB. Fine for the capstone and a pilot; switch to Vercel Pro and Supabase Pro before real commercial use (`docs/COSTS_AND_LIMITS.md`).
2. **Email still uses Supabase's built-in sender** until the Brevo SMTP step is done (`scripts/handover/setup-services.ps1`). The built-in sender allows only a few emails per hour, so many sign-ups or password resets in one hour can be delayed. The branded templates are ready in `supabase/templates/`.
3. **No staging database yet.** Preview deployments are now cut off from production (no production keys), so they cannot harm it, but they also cannot run the app until the staging project is created and wired (same script). Until then, test risky changes on the local QA stack.
4. **External uptime monitor not set up.** Needs an UptimeRobot account (settings in `docs/OPERATIONS.md`). The GitHub "Uptime check" runs as a backup, but GitHub throttles it to a few runs a day.
5. **Mobile load time.** Lighthouse mobile LCP (simulated slow 4G) is about 3.3 s on the home page and 4.4–4.9 s on the marketplace and product pages, above the 2.5 s target. Real visitors on 4G/Wi-Fi see the main content in about 1 s (observed LCP). Further gains need server-side rendering of public pages.
6. **Public catalogue is cached up to ~2.5 minutes.** A newly approved listing reaches signed-out visitors after a refresh within ~2.5 minutes (edge cache); signed-in staff see it live.
7. **Realtime limits.** Supabase Free allows about 200 simultaneous live connections. Above that, pages fall back to refreshing every 30 seconds. The support-chat stream (SSE) is best-effort on Vercel; chat still arrives through Realtime and polling.
8. **Pay Online (instant) is test mode only.** It uses PayMongo test keys; going live needs a verified PayMongo business account before Jan 29 2027 (`docs/PAYMONGO.md`). The module is off by default.
9. **Legal text not lawyer-reviewed.** The Privacy notice and Terms of use were written by the project team against RA 10173; have them reviewed before commercial launch.
10. **Load capacity.** Tested at 50 concurrent users for 2 minutes: 0% errors, p95 under 0.9 s. Not tested beyond that on the free plans.
11. **Storage files are not in the nightly backup.** Photos, receipts and IDs stay in Supabase Storage; download buckets manually if an offline copy is needed.
12. **Test records remain in production.** Cancelled and refunded `E2E TEST …` orders and archived quotations from automated runs are kept on purpose: they are part of the audit trail (order events, payment events) and are hidden from active lists. Demo accounts (`@agricoop.demo`) can be removed with `node scripts/demo/demo-data.mjs --remove --yes`.
13. **Dashboard code size.** `client/src/pages/Dashboard.tsx` holds four role workspaces in one large file; it works but is harder to change.
