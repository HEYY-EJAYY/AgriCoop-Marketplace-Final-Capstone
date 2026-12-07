# SuperAdmin guide

SuperAdmins run the whole platform. Accounts are created by another SuperAdmin; the role can't be
chosen at sign-up.

![Overview](images/superadmin-overview.png)

| Section | What you do |
| --- | --- |
| **User Management** | All accounts: approve, suspend, change role, soft-delete (keeps history) or permanently delete (asks for confirmation; cannot be undone). |
| **OfficerAdmin Management** | Approve cooperative admin applications. |
| **Cooperative Management** | Create, edit and soft-delete cooperatives (duplicate names are flagged). |
| **Product Management** | Platform-wide listing review. |
| **Website & Platform Settings** | Payment toggles (cash pickup/delivery, manual online QR, **Pay Online (instant)**), the platform QR account. |
| **System Health** | Service and database status. |
| **Security & Audit Logs** | Every audited action across cooperatives. |

![Users](images/superadmin-users.png)
![Cooperatives](images/superadmin-cooperatives.png)
![Settings](images/superadmin-settings.png)
![Health](images/superadmin-health.png)

## Payment settings
- **Online payment** needs one active account with a QR image (form under the toggles).
- **Pay Online (instant)** needs the PayMongo keys on the server (`docs/PAYMONGO.md`); the hint
  under the toggle says whether they are set. It is off by default; switch it on only when the
  cooperative is ready to accept QR Ph payments.
