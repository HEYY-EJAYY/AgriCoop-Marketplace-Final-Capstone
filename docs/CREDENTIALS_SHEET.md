# Credentials sheet (fill in privately)

Print or copy this page, fill in the passwords **by hand or in a password manager**, and hand it over in person. Never commit a filled-in copy, never email it, never paste it into chat.

Each password should be changed by the new owner on first sign-in.

## AgriCoop app accounts

Sign-in page: https://agricoop-marketplace-final-capstone.vercel.app/auth

| Role | Who | Email | Password |
| --- | --- | --- | --- |
| System Admin (SuperAdmin) | Joan Athan Nelle Cahiyang | joanathancahiyang59@gmail.com | Password: |
| System Admin (SuperAdmin) | Erol Daguinod Jr. | provided separately | Password: |
| Cooperative Officer | "Cooperative Officer" account | joanathannellecahiyang60@gmail.com | Password: |
| Buyer | "EJAY" test buyer | joanathannellecahiyang19@gmail.com | Password: |
| Seller (Farmer) | "Marketplace Seller" | kentoyluterte@gmail.com | Password: |
| Demo buyers/sellers (`@agricoop.demo`) | Seeded demo people, no real inbox | see Dashboard → Users | Password: (not needed; demo only) |

## Services

| Service | Login URL | Account email | Password / key | Notes |
| --- | --- | --- | --- | --- |
| GitHub | https://github.com/login | | Password: | Repo `HEYY-EJAYY/AgriCoop-Marketplace-Final-Capstone`; turn on 2FA |
| Vercel | https://vercel.com/login | | Password: | Team `ejay5`, project `agricoop-marketplace-final-capstone` |
| Supabase | https://supabase.com/dashboard/sign-in | | Password: | Projects `adxprwseqawqrwuijata` (production), `agricoop-staging` |
| Supabase database (production) | Supabase → Project Settings → Database | user `postgres` | Password: | Rotating it: `docs/OPERATIONS.md` |
| Brevo (email sending) | https://app.brevo.com | | Password: | SMTP key lives only in Supabase SMTP settings |
| UptimeRobot | https://dashboard.uptimerobot.com/login | | Password: | Monitors "AgriCoop site", "AgriCoop API health" |
| PayMongo (test mode) | https://dashboard.paymongo.com | | Password: | Test keys only; deadline Jan 29 2027 |
| Backup passphrase | GitHub secret `BACKUP_PASSPHRASE` | — | Passphrase: | Needed to decrypt backups (`docs/RESTORE.md`) |
