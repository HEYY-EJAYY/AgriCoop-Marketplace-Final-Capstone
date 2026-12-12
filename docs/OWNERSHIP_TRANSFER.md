# Ownership transfer

How to hand every account behind AgriCoop to the client (the cooperative) and then remove Ej's and the agent's access. Do the steps in order; the site stays online throughout.

Before you start, the client needs: a GitHub account, a Vercel account, a Supabase account, a Brevo account, an UptimeRobot account and (for online payments) a PayMongo account, all on an email the cooperative controls (not a personal one). Use a password manager.

## 1. GitHub repository

1. https://github.com/HEYY-EJAYY/AgriCoop-Marketplace-Final-Capstone/settings → **Danger Zone → Transfer ownership** → enter the client's username or organization.
2. The client accepts the email. GitHub redirects the old URL to the new one.
3. Re-create the Actions secrets on the new repo if they did not carry over (Settings → Secrets and variables → Actions): `SUPABASE_DB_URL`, `BACKUP_PASSPHRASE`, `E2E_*` (eight values). Values come from the credentials sheet, typed directly into GitHub.
4. In Vercel (step 2) reconnect the Git repository if the project lost its link.

## 2. Vercel project

1. The client creates a Vercel team (Pro is required for commercial use; see `docs/COSTS_AND_LIMITS.md`).
2. https://vercel.com/ejay5/agricoop-marketplace-final-capstone/settings → **General → Transfer Project** → choose the client's team. Environment variables, domains and deployments move with the project.
3. In the client's team: Settings → Git → confirm the repository link; deploy `main` once and check `/api/health`.

## 3. Supabase (production and staging)

1. The client creates a Supabase organization.
2. For each project (`adxprwseqawqrwuijata` production, `agricoop-staging`): Project Settings → General → **Transfer project** → choose the client's organization. The URL, keys and data stay the same, so nothing else changes.
3. Invite the client's people to the organization (Organization → Team) and remove Ej's account afterwards.
4. Reset the database password (see `docs/OPERATIONS.md` → Rotate secrets) so only the client knows it.

## 4. Email provider (Brevo)

Brevo accounts cannot be transferred. The client:

1. Signs up at https://onboarding.brevo.com/account/register, verifies a sender (ideally on the cooperative's domain), creates an SMTP key.
2. Supabase → Authentication → Emails → SMTP settings: replace the username, password (SMTP key) and sender email. Templates stay as they are.
3. Sends a password reset to themselves to confirm. Ej then deletes the old Brevo account.

## 5. Uptime monitor (UptimeRobot)

The client creates an account and two monitors with the settings in `docs/OPERATIONS.md` → Monitoring (or Ej adds the client's email as an alert contact and then the client re-creates the monitors). Delete Ej's monitors afterwards.

## 6. PayMongo

PayMongo accounts belong to a business and cannot be moved. The cooperative opens its own **business** account, gets it verified, then follows `docs/PAYMONGO.md` → "Going live" with its own keys. Ej's test account should be closed after Jan 29 2027 or when no longer needed.

## 7. Analytics

Vercel Web Analytics and Speed Insights move with the Vercel project. Nothing to do.

## 8. App accounts

1. The client signs up in the app with the cooperative's email; Ej (SuperAdmin) changes that user's role to SuperAdmin, or the client asks Ej to do it before handover.
2. Hand over the role accounts from `docs/CREDENTIALS_SHEET.md` privately; the client changes every password in Profile.
3. Ej's personal SuperAdmin account: the new SuperAdmin removes it (Dashboard → Users → delete) after confirming they can do everything.

## 9. Revoke Ej's and the agent's access (last step)

| Where | What to revoke |
| --- | --- |
| GitHub | Ej removed as collaborator; Ej's personal access tokens for this repo (https://github.com/settings/tokens); the Claude GitHub app on the repo (repo Settings → GitHub Apps / Integrations) |
| Vercel | Ej removed from the team; tokens named `agricoop-*` deleted (https://vercel.com/account/settings/tokens); the Vercel MCP / integration connections for Claude |
| Supabase | Ej removed from the organization; personal access tokens named `agricoop-*` deleted (https://supabase.com/dashboard/account/tokens); Supabase MCP OAuth app authorization revoked (Account → Authorized apps) |
| Brevo, UptimeRobot, PayMongo | Ej's accounts closed or the client's people are the only users |
| GitHub Actions secrets | Rotate `BACKUP_PASSPHRASE`, `SUPABASE_DB_URL` (after the DB password reset) and `E2E_*` |
| Local copies | Ej deletes `.env.local`, `.env.e2e`, `.env.staging`, `.env.qa`, `backups/` and any downloaded backup files from their machine |

When this table is done, the client is the only party with access.
