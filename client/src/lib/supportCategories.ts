export const SUPPORT_CATEGORIES = [
  { value: "general", label: "General" },
  { value: "orders", label: "Orders" },
  { value: "payments", label: "Payments" },
  { value: "account", label: "Account" },
  { value: "privacy", label: "Privacy" },
  { value: "technical", label: "Technical issue" },
] as const;

/** Link used by the privacy notice: opens the ticket form with Privacy selected. */
export const PRIVACY_REQUEST_HREF = "/support-tickets?category=privacy";

/** Category to preselect from a `?category=` query string; unknown values fall back to general. */
export function initialSupportCategory(search: string): string {
  const requested = new URLSearchParams(search).get("category");
  return SUPPORT_CATEGORIES.some(option => option.value === requested) ? (requested as string) : "general";
}
