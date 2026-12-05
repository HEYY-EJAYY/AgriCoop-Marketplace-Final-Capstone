-- Order idempotency (WORK-ORDER-01 Task 4).
-- Checkout sends a clientRequestId (uuid) per seller group. orders.create
-- returns the existing order when the same buyer repeats the same id, and the
-- unique index makes a racing duplicate insert fail instead of creating a
-- second order. NULLs are allowed (older orders, other callers) and never
-- conflict with each other.
-- authenticated already has table-level SELECT/INSERT on agricoop_app.orders
-- (20261117131000), which covers the new column; no extra grant needed.

ALTER TABLE agricoop_app.orders
  ADD COLUMN IF NOT EXISTS "clientRequestId" uuid;

CREATE UNIQUE INDEX IF NOT EXISTS orders_buyer_client_request_idx
  ON agricoop_app.orders ("buyerId", "clientRequestId");
