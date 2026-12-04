-- orders.create / updateStatus insert agricoop_app."orderHistory" rows as the
-- request-scoped `authenticated` role. 20261118320000 granted INSERT and added
-- the RLS policy, but the id sequence was only granted to service_role, so a
-- database built from these migrations fails every order with
-- "permission denied for sequence orderHistory_id_seq".
-- Idempotent: a no-op where the grant already exists.
GRANT USAGE, SELECT ON SEQUENCE agricoop_app."orderHistory_id_seq" TO authenticated;
