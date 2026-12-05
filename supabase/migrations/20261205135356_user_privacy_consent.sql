-- Store sign-up privacy consent server-side (WORK-ORDER-01 Task 8).
-- auth.register requires privacyConsent: true and, after creating the user row,
-- sets these columns once in the new user's own authenticated scope.
-- Existing users keep NULL (consent not recorded before this change).

ALTER TABLE agricoop_app.users
  ADD COLUMN IF NOT EXISTS "privacyConsentAt" timestamp,
  ADD COLUMN IF NOT EXISTS "privacyNoticeVersion" varchar(40);

-- The registration path updates its own row under agricoop_auth_users_self_update.
GRANT SELECT ("privacyConsentAt", "privacyNoticeVersion") ON TABLE agricoop_app.users TO authenticated;
GRANT UPDATE ("privacyConsentAt", "privacyNoticeVersion") ON TABLE agricoop_app.users TO authenticated;
