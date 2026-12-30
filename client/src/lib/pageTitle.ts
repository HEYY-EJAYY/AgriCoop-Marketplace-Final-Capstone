import { useEffect } from "react";
import { useLocation } from "wouter";

export const SITE_TITLE = "AgriCoop | Grow fairer local trade";

const STATIC_TITLES: Record<string, string> = {
  "/about": "How AgriCoop works",
  "/privacy": "Privacy notice",
  "/terms": "Terms of use",
  "/auth": "Sign in",
  "/checkout": "Checkout",
  "/payment/return": "Payment",
  "/marketplace": "Marketplace",
  "/activity": "My Orders",
  "/messages": "Messages",
  "/profile": "Profile",
  "/support": "Support",
  "/support-tickets": "Support tickets",
  "/reports": "Reports",
  "/admin/payment-options": "Payment options",
  "/admin/audit-logs": "Audit logs",
  "/dashboard": "Dashboard",
  "/applications/cooperative-admin": "Cooperative admin application",
  "/404": "Page not found",
};

const DYNAMIC_TITLES: Array<[RegExp, string]> = [
  [/^\/products\/[^/]+\/?$/, "Product details"],
  [/^\/orders\/[^/]+\/?$/, "Order details"],
  [/^\/cooperatives\/[^/]+\/?$/, "Cooperative"],
];

/** Browser tab title for a route path. Unknown paths render the 404 page. */
export function pageTitleFor(pathname: string): string {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (path === "/") return SITE_TITLE;
  const label =
    STATIC_TITLES[path] ?? DYNAMIC_TITLES.find(([pattern]) => pattern.test(path))?.[1] ?? "Page not found";
  return `${label} | AgriCoop`;
}

/** Keeps document.title in sync with the current route. */
export function RouteTitle() {
  const [location] = useLocation();
  useEffect(() => {
    document.title = pageTitleFor(location);
  }, [location]);
  return null;
}
