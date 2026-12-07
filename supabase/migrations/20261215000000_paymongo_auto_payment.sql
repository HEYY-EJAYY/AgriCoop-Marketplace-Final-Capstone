-- Automatic PayMongo QR Ph payment ("online_auto").
--   1. A platform toggle, OFF by default. The option shows only when it is on AND the server
--      has PAYMONGO_SECRET_KEY.
--   2. A webhook idempotency log. Written only by the server (connection role, no user
--      session); staff may read it. Buyers, sellers and anon have no access.
--   3. The paymentAttempts table (declared in Drizzle, never created) with lookup indexes.
-- Additive only: no existing row or policy changes.

ALTER TABLE agricoop_app."systemPaymentSettings"
  ADD COLUMN IF NOT EXISTS "paymongoEnabled" boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS agricoop_app."paymentWebhookEvents" (
  id text PRIMARY KEY,
  type varchar(80) NOT NULL,
  "receivedAt" timestamp NOT NULL DEFAULT now()
);

ALTER TABLE agricoop_app."paymentWebhookEvents" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE agricoop_app."paymentWebhookEvents" FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE agricoop_app."paymentWebhookEvents" TO authenticated;

DROP POLICY IF EXISTS payment_webhook_events_staff_select ON agricoop_app."paymentWebhookEvents";
CREATE POLICY payment_webhook_events_staff_select
  ON agricoop_app."paymentWebhookEvents"
  FOR SELECT TO authenticated
  USING ((SELECT agricoop_app.is_staff()));

-- Payment attempts (one row per PayMongo checkout session per order). The table is declared in
-- drizzle/pg-schema.ts but was never created in the database; online_auto is its first user.
-- Server-written only (connection role); staff may read; buyers/sellers/anon have no access.
CREATE TABLE IF NOT EXISTS agricoop_app."paymentAttempts" (
  id serial PRIMARY KEY,
  "paymentId" integer NOT NULL REFERENCES agricoop_app.payments(id),
  "attemptNumber" integer NOT NULL DEFAULT 1,
  "paymentMethod" varchar(64) NOT NULL DEFAULT 'f2f',
  "referenceNumber" varchar(160),
  "externalId" varchar(128),
  "evidenceUrl" varchar(1000),
  status text NOT NULL DEFAULT 'pending',
  "submittedAt" timestamp NOT NULL DEFAULT now(),
  "reviewedByUserId" integer REFERENCES agricoop_app.users(id) ON DELETE SET NULL,
  "rejectionReason" text,
  metadata text,
  "createdAt" timestamp NOT NULL DEFAULT now(),
  "updatedAt" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT payment_attempts_status_check CHECK (status IN ('pending','submitted','under_review','approved','rejected','failed','expired','cancelled'))
);
CREATE UNIQUE INDEX IF NOT EXISTS payment_attempts_payment_id_attempt_number_idx
  ON agricoop_app."paymentAttempts" ("paymentId", "attemptNumber");
CREATE INDEX IF NOT EXISTS payment_attempts_reference_number_idx
  ON agricoop_app."paymentAttempts" ("referenceNumber");
CREATE INDEX IF NOT EXISTS payment_attempts_external_id_idx
  ON agricoop_app."paymentAttempts" ("externalId");
CREATE INDEX IF NOT EXISTS payment_attempts_reviewed_by_user_id_idx
  ON agricoop_app."paymentAttempts" ("reviewedByUserId");

ALTER TABLE agricoop_app."paymentAttempts" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE agricoop_app."paymentAttempts" FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE agricoop_app."paymentAttempts" TO authenticated;

DROP POLICY IF EXISTS payment_attempts_staff_select ON agricoop_app."paymentAttempts";
CREATE POLICY payment_attempts_staff_select
  ON agricoop_app."paymentAttempts"
  FOR SELECT TO authenticated
  USING ((SELECT agricoop_app.is_staff()));
