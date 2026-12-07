# Cooperative officer guide

Officers (OfficerAdmin) manage one cooperative. Apply through **Cooperative admin application**;
a SuperAdmin approves you.

![Overview](images/officer-overview.png)

## Daily work
| Section | What you do |
| --- | --- |
| **Orders** | Approve new orders (stock is checked), cancel if needed, record cash, complete with the final delivered quantities. |
| **Payments** | Verify or reject uploaded receipts (manual QR). Refunds: record → mark pending → completed with the bank/GCash/PayMongo reference. A paid order can be cancelled only after a full refund. |
| **Products** | Approve or reject new and edited listings, classify fulfilment type. |
| **Sellers / buyers** | Approve verification documents and cooperative association requests. |
| **Cooperative** | Pickup address, contact number, hours and instructions shown to buyers at checkout. |

![Orders](images/officer-orders.png)
![Payments](images/officer-payments.png)
![Products](images/officer-products.png)
![Sellers](images/officer-sellers.png)
![Cooperative](images/officer-cooperative.png)

## An order from start to finish
1. **Approve order** (Submitted → Confirmed).
2. The seller marks it **Ready**.
3. Cash orders: when the full amount is paid, **Record cash received** (a confirmation dialog appears).
   Online orders: verify the receipt, or for **Pay Online (instant)** nothing to do: PayMongo's
   signed confirmation marks it paid and you get a notification.
4. **Complete** with the final quantities (the total must match the payment).

![Order detail](images/officer-order-detail.png)

## Refunds for Pay Online (instant)
Refund in the PayMongo dashboard (Payments → the `pay_…` reference → Refund), then record it under
**Refund management** with PayMongo's refund id. If a payment arrives for an order already cancelled,
you get a "Refund needed" notification.

## Oversight
**Audit logs** list every approval, payment and status change for your cooperative (filter by type).
**Reports** export orders and sales as CSV.

![Audit log](images/officer-audit-log.png)
![Reports](images/officer-reports.png)
