-- Supabase advisor fixes approved by Ej on 2026-12-06 (performance only; same access rules).
--
-- 1. auth_rls_initplan: two agricoop_app policies made Postgres re-evaluate a function per row.
--    The logic of both policies is unchanged; only the calls are wrapped in a scalar sub-select
--    so they are evaluated once per statement.
--    - profileVerificationSubmissions self insert: current_setting(...) was unwrapped.
--    - orderHistory select: auth.uid() was cast inside the sub-select, which defeats the planner
--      (and the linter); it is now (select auth.uid())::text.
-- 2. duplicate_index: orderHistory had two identical (orderId, createdAt) indexes; keep
--    order_history_order_id_idx (the name drizzle/pg-schema.ts declares).
-- 3. unindexed_foreign_keys: add the indexes the app's hot paths use (quotation → order lookup,
--    order history/audit trail, buyer/seller lists).
--
-- Rollback:
--   DROP INDEX IF EXISTS agricoop_app.conversations_quotation_id_idx, agricoop_app.order_events_order_id_idx,
--     agricoop_app.quotations_buyer_id_idx, agricoop_app.quotations_seller_id_idx,
--     agricoop_app.transactions_buyer_id_idx, agricoop_app.transactions_seller_id_idx;
--   CREATE INDEX order_history_order_created_idx ON agricoop_app."orderHistory" ("orderId", "createdAt");
--   and recreate the two policies from the definitions recorded in this file's header comments below.

-- Previous definitions (production, 2026-12-06):
--   agricoop_profile_verification_self_insert WITH CHECK:
--     status = 'pending' AND "reviewedBy" IS NULL AND "reviewedAt" IS NULL AND "reviewNote" IS NULL
--     AND "userId" = (SELECT users.id FROM agricoop_app.users WHERE users."openId"::text = ((SELECT auth.uid() AS uid))::text)
--     AND "storagePath" LIKE ('profile-verification-documents/' || "userId"::text || '/%')
--     AND current_setting('agricoop.profile_verification_upload_verified', true) = '1'
--   agricoop_order_history_select USING:
--     EXISTS (SELECT 1 FROM agricoop_app.orders o JOIN agricoop_app.users me ON me."openId"::text = (SELECT (auth.uid())::text AS uid)
--             WHERE o.id = "orderHistory"."orderId" AND (o."buyerId" = me.id OR o."sellerId" = me.id OR me.role IN ('admin','superadmin')))

DROP POLICY IF EXISTS agricoop_profile_verification_self_insert ON agricoop_app."profileVerificationSubmissions";
CREATE POLICY agricoop_profile_verification_self_insert
  ON agricoop_app."profileVerificationSubmissions"
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (
    status = 'pending'::agricoop_app.user_verification_status
    AND "reviewedBy" IS NULL
    AND "reviewedAt" IS NULL
    AND "reviewNote" IS NULL
    AND "userId" = (
      SELECT users.id FROM agricoop_app.users
      WHERE users."openId"::text = ((SELECT auth.uid() AS uid))::text
    )
    AND "storagePath" LIKE ('profile-verification-documents/' || "userId"::text || '/%')
    AND (SELECT current_setting('agricoop.profile_verification_upload_verified', true)) = '1'
  );

DROP POLICY IF EXISTS agricoop_order_history_select ON agricoop_app."orderHistory";
CREATE POLICY agricoop_order_history_select
  ON agricoop_app."orderHistory"
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM agricoop_app.orders o
      JOIN agricoop_app.users me ON me."openId"::text = ((SELECT auth.uid() AS uid))::text
      WHERE o.id = "orderHistory"."orderId"
        AND (
          o."buyerId" = me.id
          OR o."sellerId" = me.id
          OR me.role = ANY (ARRAY['admin'::agricoop_app.user_role, 'superadmin'::agricoop_app.user_role])
        )
    )
  );

DROP INDEX IF EXISTS agricoop_app.order_history_order_created_idx;

CREATE INDEX IF NOT EXISTS conversations_quotation_id_idx ON agricoop_app.conversations ("quotationId");
CREATE INDEX IF NOT EXISTS order_events_order_id_idx ON agricoop_app."orderEvents" ("orderId");
CREATE INDEX IF NOT EXISTS quotations_buyer_id_idx ON agricoop_app.quotations ("buyerId");
CREATE INDEX IF NOT EXISTS quotations_seller_id_idx ON agricoop_app.quotations ("sellerId");
CREATE INDEX IF NOT EXISTS transactions_buyer_id_idx ON agricoop_app.transactions ("buyerId");
CREATE INDEX IF NOT EXISTS transactions_seller_id_idx ON agricoop_app.transactions ("sellerId");
