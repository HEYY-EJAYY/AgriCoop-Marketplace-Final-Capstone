type NotificationTarget = { link: string | null; type: string };

/** Where a notification leads. Older notifications stored a plain "/dashboard", so the type picks the right section. */
export function notificationHref(notification: NotificationTarget, role: string): string {
  const link = notification.link?.startsWith("/") && !notification.link.startsWith("//") ? notification.link : "/dashboard";
  if (link !== "/dashboard" || (role !== "buyer" && role !== "seller")) return link;
  if (notification.type.startsWith("profile_verification_")) return "/profile#verification";
  if (notification.type === "quotation_updated" && role === "seller") return "/dashboard?tab=quotations";
  return link;
}
