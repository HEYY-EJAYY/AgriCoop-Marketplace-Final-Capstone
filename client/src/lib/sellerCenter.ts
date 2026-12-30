export type SellerCenterTab = "listings" | "orders" | "quotations";

/** Reads ?tab=; the older ?queue=action link also opens the order queue. */
export function sellerCenterTab(search: string): SellerCenterTab {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const tab = params.get("tab");
  if (tab === "orders" || tab === "quotations") return tab;
  return params.get("queue") === "action" ? "orders" : "listings";
}
