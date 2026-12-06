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

export type PrivacyConsentStatus = { consentedAt: string | null; noticeVersion: string | null };

/** The signed-in user's stored consent (null fields when none is recorded yet). */
export async function readPrivacyConsent(executor: SqlExecutor, openId: string): Promise<PrivacyConsentStatus> {
  const rows = Array.from(await executor.execute(sql`
    select "privacyConsentAt" as "consentedAt", "privacyNoticeVersion" as "noticeVersion"
      from agricoop_app.users
     where "openId" = ${openId}
     limit 1
  `) as Iterable<{ consentedAt: Date | string | null; noticeVersion: string | null }>);
  const row = rows[0];
  if (!row || row.consentedAt == null) return { consentedAt: null, noticeVersion: row?.noticeVersion ?? null };
  const at = row.consentedAt instanceof Date ? row.consentedAt.toISOString() : String(row.consentedAt);
  return { consentedAt: at, noticeVersion: row.noticeVersion };
}
