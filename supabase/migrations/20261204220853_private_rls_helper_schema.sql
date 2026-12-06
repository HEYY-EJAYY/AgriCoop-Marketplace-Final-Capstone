-- Version 20261204220853 matches supabase_migrations.schema_migrations on
-- production (recorded by apply_migration on 2026-12-04). Renamed from
-- 20261215000000 so the repo and the migration history agree.

-- Move the two SECURITY DEFINER RLS helpers out of the API-exposed `public`
-- schema so they can no longer be called as /rest/v1/rpc/* endpoints.
--
-- Supabase advisors 0028/0029 flagged:
--   public.get_my_role()                       (anon + authenticated)
--   public.agricoop_profile_visible(uuid)      (authenticated)
--
-- Both are referenced by RLS policies on legacy public.* tables and on
-- public.profiles. Policies store the function OID, so ALTER ... SET SCHEMA
-- keeps every policy working unchanged. The roles keep EXECUTE (policies run
-- with the caller's privileges) and get USAGE on the new schema, which is not
-- in PostgREST's exposed schemas, so it is unreachable through the Data API.

CREATE SCHEMA IF NOT EXISTS agricoop_private;

REVOKE ALL ON SCHEMA agricoop_private FROM PUBLIC;
GRANT USAGE ON SCHEMA agricoop_private TO anon, authenticated, service_role;

DO $$
BEGIN
  IF to_regprocedure('public.get_my_role()') IS NOT NULL THEN
    ALTER FUNCTION public.get_my_role() SET SCHEMA agricoop_private;
  END IF;

  IF to_regprocedure('public.agricoop_profile_visible(uuid)') IS NOT NULL THEN
    ALTER FUNCTION public.agricoop_profile_visible(uuid) SET SCHEMA agricoop_private;
  END IF;
END
$$;

-- Keep the existing caller grants explicit (unchanged behaviour for RLS).
REVOKE ALL ON FUNCTION agricoop_private.get_my_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION agricoop_private.get_my_role()
  TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION agricoop_private.agricoop_profile_visible(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION agricoop_private.agricoop_profile_visible(uuid)
  TO authenticated, service_role;
