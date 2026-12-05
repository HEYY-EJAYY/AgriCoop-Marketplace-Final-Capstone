-- Production version 20261205002059 (applied 2026-12-05 00:20 UTC).
-- Stop streaming full agricoop_app.users rows over Supabase Realtime.
-- Realtime sends the whole row (email, phone, address, birthdate) to any
-- subscriber whose RLS allows it, and approved sellers/officers are readable
-- by every signed-in user. See docs/proposals/users-pii-exposure.md.
-- Staff dashboards still refresh on navigation, window focus and after every
-- mutation; approval notices still arrive through `notifications`.
-- Rollback: ALTER PUBLICATION supabase_realtime ADD TABLE agricoop_app.users;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'agricoop_app' AND tablename = 'users'
  ) THEN
    ALTER PUBLICATION supabase_realtime DROP TABLE agricoop_app.users;
  END IF;
END
$$;
