import { isAutoOnlinePaymentMethod } from "./paymentMethods";

/** Orders in these states are finished. Every other state is active and must stay visible to all parties. */
export const FINISHED_ORDER_STATUSES = ["completed", "delivered", "cancelled"] as const;

export function isFinishedOrderStatus(status: string): boolean {
  return (FINISHED_ORDER_STATUSES as readonly string[]).includes(status);
}

type OrderState = { status: string; paymentStatus: string; paymentMethod: string | null };

function isOnlineMethod(method: string | null) {
  return method === "online" || method === "gcash" || isAutoOnlinePaymentMethod(method);
}

export function isUnpaidStatus(paymentStatus: string) {
  return ["pending", "F2F-pending-confirmation", "failed", "expired"].includes(paymentStatus);
}

export type BuyerOrderTab = "to_pay" | "to_confirm" | "to_ship" | "to_receive" | "completed" | "cancelled";

export const BUYER_ORDER_TABS: ReadonlyArray<{ id: BuyerOrderTab | "all"; label: string; hint: string }> = [
  { id: "all", label: "All", hint: "Every order you have placed." },
  { id: "to_pay", label: "To Pay", hint: "Online orders waiting for your payment. Cash orders are paid at pickup or delivery." },
  { id: "to_confirm", label: "To Confirm", hint: "Orders waiting for the cooperative officer to approve them." },
  { id: "to_ship", label: "To Ship", hint: "Approved orders the seller is preparing." },
  { id: "to_receive", label: "To Receive", hint: "Orders ready for pickup or on the way to you." },
  { id: "completed", label: "Completed", hint: "Orders received and fully paid." },
  { id: "cancelled", label: "Cancelled", hint: "Orders that were cancelled or declined." },
];

/** The single tab an order belongs to. Checked top to bottom, so tabs never overlap. */
export function buyerOrderTab(order: OrderState): BuyerOrderTab {
  if (order.status === "cancelled") return "cancelled";
  if (order.status === "completed" || order.status === "delivered") return "completed";
  if (isOnlineMethod(order.paymentMethod) && isUnpaidStatus(order.paymentStatus)) return "to_pay";
  if (order.status === "submitted") return "to_confirm";
  if (order.status === "ready" || order.status === "shipped") return "to_receive";
  return "to_ship";
}

export type SellerQueueTab = "needs_action" | "preparing" | "ready" | "completed" | "cancelled";

export const SELLER_QUEUE_TABS: ReadonlyArray<{ id: SellerQueueTab; label: string; hint: string }> = [
  { id: "needs_action", label: "Needs Action", hint: "New orders. Confirm availability if asked, or decline what you cannot supply." },
  { id: "preparing", label: "Preparing", hint: "Approved orders. Mark them ready once prepared." },
  { id: "ready", label: "Ready", hint: "Waiting for pickup or delivery and for the officer to complete them." },
  { id: "completed", label: "Completed", hint: "Fulfilled and paid orders." },
  { id: "cancelled", label: "Cancelled", hint: "Orders that were cancelled or declined." },
];

export function sellerQueueTab(status: string): SellerQueueTab {
  if (status === "cancelled") return "cancelled";
  if (status === "completed" || status === "delivered") return "completed";
  if (status === "ready" || status === "shipped") return "ready";
  if (status === "submitted") return "needs_action";
  return "preparing";
}

export type QuotationTab = "requested" | "responded" | "accepted" | "declined";

export const QUOTATION_TABS: ReadonlyArray<{ id: QuotationTab; label: string }> = [
  { id: "requested", label: "Requested" },
  { id: "responded", label: "Responded" },
  { id: "accepted", label: "Accepted" },
  { id: "declined", label: "Declined" },
];

export function quotationTab(status: string): QuotationTab {
  if (status === "requested" || status === "responded" || status === "accepted") return status;
  return "declined";
}

export function countByTab<T, K extends string>(rows: readonly T[], tabOf: (row: T) => K): Partial<Record<K, number>> {
  const counts: Partial<Record<K, number>> = {};
  for (const row of rows) counts[tabOf(row)] = (counts[tabOf(row)] ?? 0) + 1;
  return counts;
}

/** Cash is due on handover, so an unpaid cash order is not "Pending". Null when the normal label applies. */
export function cashDueLabel(order: OrderState): string | null {
  if (isFinishedOrderStatus(order.status) || !isUnpaidStatus(order.paymentStatus)) return null;
  if (order.paymentMethod === "cash_pickup") return "Pay at pickup";
  if (order.paymentMethod === "cash_delivery") return "Pay on delivery";
  return null;
}

export function canPartyCancelOrder(party: "buyer" | "seller", status: string): boolean {
  if (party === "buyer") return status === "submitted";
  return status === "submitted" || status === "confirmed" || status === "ready";
}

/** Money was received or may have been sent, so an officer must settle it before the order is cancelled. */
export function cancellationNeedsOfficer(paymentStatus: string): boolean {
  return paymentStatus === "paid" || paymentStatus === "verified" || paymentStatus === "awaiting_verification";
}
