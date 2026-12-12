# AgriCoop administration guide (System Admin and Cooperative Officer)

Part 1 is for the System Admin (SuperAdmin), who runs the whole platform. Part 2 is for Cooperative Officers, who manage one cooperative. Site: https://agricoop-marketplace-final-capstone.vercel.app

# Part 1: System Admin

SuperAdmins run the whole platform. Accounts are created by another SuperAdmin; the role can't be
chosen at sign-up.

![Overview](guides/images/superadmin-overview.png)

| Section | What you do |
| --- | --- |
| **User Management** | All accounts: approve, suspend, change role, soft-delete (keeps history) or permanently delete (asks for confirmation; cannot be undone). |
| **OfficerAdmin Management** | Approve cooperative admin applications. |
| **Cooperative Management** | Create, edit and soft-delete cooperatives (duplicate names are flagged). |
| **Product Management** | Platform-wide listing review. |
| **Website & Platform Settings** | Payment toggles (cash pickup/delivery, manual online QR, **Pay Online (instant)**), the platform QR account. |
| **System Health** | Service and database status. |
| **Security & Audit Logs** | Every audited action across cooperatives. |

![Users](guides/images/superadmin-users.png)
![Cooperatives](guides/images/superadmin-cooperatives.png)
![Settings](guides/images/superadmin-settings.png)
![Health](guides/images/superadmin-health.png)

### Payment settings
- **Online payment** needs one active account with a QR image (form under the toggles).
- **Pay Online (instant)** needs the PayMongo keys on the server (`docs/PAYMONGO.md`); the hint
  under the toggle says whether they are set. It is off by default; switch it on only when the
  cooperative is ready to accept QR Ph payments.

# Part 2: Cooperative Officer

Officers (OfficerAdmin) manage one cooperative. Apply through **Cooperative admin application**;
a SuperAdmin approves you.

![Overview](guides/images/officer-overview.png)

### Daily work
| Section | What you do |
| --- | --- |
| **Orders** | Approve new orders (stock is checked), cancel if needed, record cash, complete with the final delivered quantities. |
| **Payments** | Verify or reject uploaded receipts (manual QR). Refunds: record → mark pending → completed with the bank/GCash/PayMongo reference. A paid order can be cancelled only after a full refund. |
| **Products** | Approve or reject new and edited listings, classify fulfilment type. |
| **Sellers / buyers** | Approve verification documents and cooperative association requests. |
| **Cooperative** | Pickup address, contact number, hours and instructions shown to buyers at checkout. |

![Orders](guides/images/officer-orders.png)
![Payments](guides/images/officer-payments.png)
![Products](guides/images/officer-products.png)
![Sellers](guides/images/officer-sellers.png)
![Cooperative](guides/images/officer-cooperative.png)

### An order from start to finish
1. **Approve order** (Submitted → Confirmed).
2. The seller marks it **Ready**.
3. Cash orders: when the full amount is paid, **Record cash received** (a confirmation dialog appears).
   Online orders: verify the receipt, or for **Pay Online (instant)** nothing to do: PayMongo's
   signed confirmation marks it paid and you get a notification.
4. **Complete** with the final quantities (the total must match the payment).

![Order detail](guides/images/officer-order-detail.png)

### Refunds for Pay Online (instant)
Refund in the PayMongo dashboard (Payments → the `pay_…` reference → Refund), then record it under
**Refund management** with PayMongo's refund id. If a payment arrives for an order already cancelled,
you get a "Refund needed" notification.

### Oversight
**Audit logs** list every approval, payment and status change for your cooperative (filter by type).
**Reports** export orders and sales as CSV.

![Audit log](guides/images/officer-audit-log.png)
![Reports](guides/images/officer-reports.png)

# Live updates

Pages update on their own: new orders, status changes, payments, messages and the notification count appear within a few seconds without reloading. The small indicator next to the bell shows **Live** (green) when this is working. **Reconnecting…** (amber) means the connection dropped (for example on weak mobile data); the page then refreshes itself every 30 seconds until it is back. **Offline** (red) means your device has no internet.


# Operations

Deploying, backups, restoring, rotating passwords and what to do when the site is down are in [OPERATIONS.md](OPERATIONS.md).
