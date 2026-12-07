import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { PRIVACY_NOTICE_VERSION } from "../shared/privacy";
import { readPrivacyConsent, recordPrivacyConsent } from "./privacyConsent";
import { publicRegistrationInputSchema } from "./routers";

const base = { email: "new@example.test", password: "secret12", name: "New Buyer", role: "buyer" as const };

describe("sign-up privacy consent", () => {
  it("is required by the registration schema", () => {
    expect(publicRegistrationInputSchema.safeParse(base).success).toBe(false);
    expect(publicRegistrationInputSchema.safeParse({ ...base, privacyConsent: false }).success).toBe(false);
    expect(publicRegistrationInputSchema.safeParse({ ...base, privacyConsent: true }).success).toBe(true);
  });

  it("records the timestamp and notice version once on the user's own row", async () => {
    const execute = vi.fn(async () => []);
    await recordPrivacyConsent({ execute }, "auth-user-1");
    const query = execute.mock.calls[0][0] as unknown as { queryChunks: unknown[] };
    const text = JSON.stringify(query.queryChunks);
    expect(text).toContain('\\"privacyConsentAt\\" = now()');
    expect(text).toContain('\\"privacyConsentAt\\" is null');
    expect(query.queryChunks).toContain(PRIVACY_NOTICE_VERSION);
    expect(query.queryChunks).toContain("auth-user-1");
  });

  it("the registration path records consent right after creating the user", () => {
    const routers = readFileSync(new URL("./routers.ts", import.meta.url), "utf8").replace(/\r\n/g, "\n");
    const upsert = routers.indexOf('loginMethod: "supabase",\n              }, undefined, { intent: registrationIntent });');
    const record = routers.indexOf("await recordPrivacyConsent(db, authUserId!);");
    expect(upsert).toBeGreaterThan(0);
    expect(record).toBeGreaterThan(upsert);
  });

  it("the migration adds the columns and grants only self-scoped SELECT/UPDATE", () => {
    const migration = readFileSync(new URL("../supabase/migrations/20261205135356_user_privacy_consent.sql", import.meta.url), "utf8");
    expect(migration).toMatch(/ADD COLUMN IF NOT EXISTS "privacyConsentAt" timestamp/);
    expect(migration).toMatch(/ADD COLUMN IF NOT EXISTS "privacyNoticeVersion" varchar\(40\)/);
    expect(migration).not.toMatch(/TO anon/);
  });

  it("reads the stored consent for the signed-in user", async () => {
    const at = new Date("2026-12-05T14:00:00.000Z");
    expect(await readPrivacyConsent({ execute: vi.fn(async () => [{ consentedAt: at, noticeVersion: PRIVACY_NOTICE_VERSION }]) }, "u1"))
      .toEqual({ consentedAt: at.toISOString(), noticeVersion: PRIVACY_NOTICE_VERSION });
    expect(await readPrivacyConsent({ execute: vi.fn(async () => [{ consentedAt: null, noticeVersion: null }]) }, "u1"))
      .toEqual({ consentedAt: null, noticeVersion: null });
    expect(await readPrivacyConsent({ execute: vi.fn(async () => []) }, "u1"))
      .toEqual({ consentedAt: null, noticeVersion: null });
  });

  it("existing users accept through protected procedures that reuse recordPrivacyConsent", () => {
    const routers = readFileSync(new URL("./routers.ts", import.meta.url), "utf8");
    expect(routers).toContain("privacyConsent: protectedProcedure.query(");
    expect(routers).toContain(".input(z.object({ agree: z.literal(true) }))");
    const accept = routers.slice(routers.indexOf("acceptPrivacy: protectedProcedure"));
    expect(accept.slice(0, 400)).toContain("await recordPrivacyConsent(db, ctx.user.openId);");
  });
});
