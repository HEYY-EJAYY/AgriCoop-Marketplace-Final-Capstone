import { sql, type SQL } from "drizzle-orm";
import { PRIVACY_NOTICE_VERSION } from "../shared/privacy";

type SqlExecutor = { execute: (query: SQL) => Promise<unknown> };

/**
 * Records the sign-up privacy consent on the user's own row. Runs inside the
 * new user's authenticated request scope (RLS self-update policy) and never
 * overwrites an earlier consent.
 */
export async function recordPrivacyConsent(executor: SqlExecutor, openId: string, version: string = PRIVACY_NOTICE_VERSION) {
  await executor.execute(sql`
    update agricoop_app.users
       set "privacyConsentAt" = now(), "privacyNoticeVersion" = ${version}
     where "openId" = ${openId} and "privacyConsentAt" is null
  `);
}
