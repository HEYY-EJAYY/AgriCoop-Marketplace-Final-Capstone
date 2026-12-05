/**
 * Password rule for every place a password is chosen (sign-up, reset, profile).
 * Free substitute for Supabase's paid leaked-password protection: at least 8
 * characters with at least one letter and one number. The same rule should be
 * set in Supabase Auth (Authentication → Policies/Settings → Password
 * requirements) so direct calls to Supabase Auth are held to it too.
 */
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const PASSWORD_HINT = "At least 8 characters, with at least one letter and one number.";

/** A plain-language reason the password is not acceptable, or null when it is. */
export function passwordProblem(password: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) return "Use at least 8 characters for your password.";
  if (password.length > PASSWORD_MAX_LENGTH) return "Use at most 128 characters for your password.";
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return "Include at least one letter and one number in your password.";
  return null;
}
