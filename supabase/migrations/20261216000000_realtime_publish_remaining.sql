-- Publish the remaining operational tables the client subscribes to
-- (client/src/lib/useRealtimeInvalidation.tsx REALTIME_TABLE_QUERIES).
-- RLS still applies: Supabase Realtime only delivers rows the subscriber may SELECT.
-- agricoop_app.users stays unpublished (20261205002059_realtime_drop_users).
-- Rollback: ALTER PUBLICATION supabase_realtime DROP TABLE agricoop_app.payments,
--   agricoop_app."supportTickets", agricoop_app."supportTicketMessages",
--   agricoop_app."cooperativeAssociationRequests";
DO $$
DECLARE
  t text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH t IN ARRAY ARRAY[
      'payments', 'supportTickets', 'supportTicketMessages', 'cooperativeAssociationRequests'
    ] LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'agricoop_app' AND tablename = t
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE agricoop_app.%I', t);
      END IF;
    END LOOP;
  END IF;
END $$;
