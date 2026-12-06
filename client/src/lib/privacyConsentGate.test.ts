import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { shouldPromptPrivacyConsent } from "./privacyConsentGate";

const base = { userPresent: true, statusLoaded: true, consentedAt: null, pathname: "/dashboard" };

describe("existing-user privacy consent prompt", () => {
  it("shows for a signed-in user with no stored consent", () => {
    expect(shouldPromptPrivacyConsent(base)).toBe(true);
    expect(shouldPromptPrivacyConsent({ ...base, pathname: "/admin/users" })).toBe(true);
  });

  it("never shows once consent is stored", () => {
    expect(shouldPromptPrivacyConsent({ ...base, consentedAt: "2026-12-05T14:00:00.000Z" })).toBe(false);
  });

  it("waits for the status and needs a signed-in user", () => {
    expect(shouldPromptPrivacyConsent({ ...base, statusLoaded: false })).toBe(false);
    expect(shouldPromptPrivacyConsent({ ...base, userPresent: false })).toBe(false);
  });

  it("stays out of the way on the notice itself and on sign-in", () => {
    expect(shouldPromptPrivacyConsent({ ...base, pathname: "/privacy" })).toBe(false);
    expect(shouldPromptPrivacyConsent({ ...base, pathname: "/privacy/" })).toBe(false);
    expect(shouldPromptPrivacyConsent({ ...base, pathname: "/auth" })).toBe(false);
    expect(shouldPromptPrivacyConsent({ ...base, pathname: "/privacy-other" })).toBe(true);
  });

  it("the prompt links the notice, requires the checkbox, records consent on accept and signs out on decline", () => {
    const src = readFileSync(new URL("../components/PrivacyConsentPrompt.tsx", import.meta.url), "utf8");
    expect(src).toContain("I've read and agree to the Privacy Notice");
    expect(src).toContain('href="/privacy"');
    expect(src).toContain("accept.mutate({ agree: true })");
    // Explicit affirmative action: the checkbox must be ticked before "Agree and continue" is enabled.
    expect(src).toContain('type="checkbox"');
    expect(src).toContain("disabled={busy || !agreed}");
    expect(src).toContain("Agree and continue");
    // Short single-line button labels (no stacked wording).
    expect(src.match(/whitespace-nowrap/g)?.length).toBe(2);
    expect(src).toContain("await logout()");
    const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
    expect(app).toContain("<PrivacyConsentPrompt/>");
  });
});
