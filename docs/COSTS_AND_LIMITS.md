# Costs and limits

AgriCoop runs entirely on free plans today. Figures below were checked in December 2026; providers change them, so confirm on the linked pages before relying on a number.

## Current monthly cost: ₱0

| Service | Plan | Limits that matter for AgriCoop | Link |
| --- | --- | --- | --- |
| **Vercel** (web + API) | Hobby (free) | **Personal, non-commercial use only.** ~1M function invocations, 100 GB bandwidth, 5,000 image transformations, 50,000 Web Analytics events per month; functions capped at 30 s (we set 30 s). When a limit is hit, that feature stops until the next 30-day cycle. | https://vercel.com/docs/plans/hobby |
| **Supabase** (database, sign-in, files, realtime) | Free | 500 MB database, 1 GB file storage, 5 GB egress, 50,000 monthly active users, ~200 concurrent realtime connections, ~2M realtime messages; **project pauses after 1 week without activity**; max 2 free projects (production + staging use both). No point-in-time recovery (our nightly backup covers this). | https://supabase.com/pricing |
| **Brevo** (Auth emails) | Free | 300 emails/day, Brevo branding in footer of some mails | https://www.brevo.com/pricing/ |
| **PayMongo** (Pay Online, optional) | Pay per transaction, no monthly fee | QR Ph about 1.34–1.5% per successful payment (+12% VAT on the fee). Individual accounts must be verified/upgraded by **Jan 29 2027**. | https://www.paymongo.com/pricing |
| **UptimeRobot** | Free | 50 monitors, 5-minute interval, email alerts | https://uptimerobot.com/pricing/ |
| **GitHub** | Free | Actions minutes are free for public repos and 2,000 min/month for private; scheduled workflows are throttled | https://github.com/pricing |

## What to upgrade first

1. **Vercel Pro (US$20/month per member)** the moment the cooperative uses AgriCoop for real sales. Hobby's terms forbid commercial use; Pro also lifts the usage caps above and adds firewall bypass rules (needed for load testing production).
2. **Supabase Pro (US$25/month)** when any of these happens: the database passes ~350 MB, more than ~150 people are signed in at once, or you need daily backups with point-in-time recovery. Pro never pauses the project, gives 8 GB database, 100 GB storage, 250 GB egress and 500 realtime connections.
3. **A domain + Brevo sender domain (₱600–1,200/year for a .ph or .com)** so mails come from `no-reply@<cooperative domain>` (better deliverability than a Gmail sender) and the site has its own address.
4. **PayMongo business account** before taking real online payments (see `docs/PAYMONGO.md`).

## Watch these numbers monthly

- Vercel → Usage (functions, bandwidth, image transformations, analytics events)
- Supabase → Reports → Database size, Storage size, Egress, Realtime connections
- Brevo → Statistics (daily sends close to 300?)
