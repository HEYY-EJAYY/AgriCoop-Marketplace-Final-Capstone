/** Paths where the consent prompt stays hidden: the notice itself (so it can be read) and sign-in. */
const CONSENT_PROMPT_EXEMPT_PATHS = ["/privacy", "/auth"];

/**
 * True when a signed-in user (any role, staff included) has no stored privacy
 * consent and should see the one-time prompt. Waits for the status query so a
 * user who already consented never sees a flash of the dialog.
 */
export function shouldPromptPrivacyConsent(input: {
  userPresent: boolean;
  statusLoaded: boolean;
  consentedAt: string | null | undefined;
  pathname: string;
}): boolean {
  if (!input.userPresent || !input.statusLoaded) return false;
  if (input.consentedAt) return false;
  const path = input.pathname.replace(/\/+$/, "") || "/";
  return !CONSENT_PROMPT_EXEMPT_PATHS.some(exempt => path === exempt || path.startsWith(`${exempt}/`));
}
