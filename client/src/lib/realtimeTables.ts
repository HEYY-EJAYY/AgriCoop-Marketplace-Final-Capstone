/**
 * Tables the client subscribes to over Supabase Realtime (postgres_changes),
 * and the tRPC queries each change invalidates.
 *
 * Every key here must be in the `supabase_realtime` publication on production
 * (see supabase/migrations/*realtime*.sql). RLS on each table scopes events to
 * rows the subscriber may SELECT. agricoop_app.users is deliberately not
 * published (full rows would carry contact details).
 */
export const REALTIME_TABLE_QUERIES: Record<string, string[]> = {
  notifications: ["notifications.mine", "notifications.pendingCounts", "auth.me"],
  orders: [
    "orders.buyerMine", "orders.sellerMine", "orders.buyerMineCounts", "notifications.pendingCounts",
    "orders.sellerMineCounts", "orders.byId", "orders.history",
    "payments.mine", "payments.reviewQueue", "payments.paymongoStatus",
    "cooperativeAdmin.overview", "admin.overview",
  ],
  orderHistory: ["orders.history", "orders.byId", "admin.overview", "cooperativeAdmin.overview"],
  orderEvents: ["orders.byId", "admin.overview", "cooperativeAdmin.overview"],
  transactions: ["admin.overview", "cooperativeAdmin.overview", "payments.mine"],
  paymentProofs: ["payments.mine", "payments.reviewQueue", "admin.overview", "cooperativeAdmin.overview", "notifications.pendingCounts"],
  payments: ["payments.mine", "payments.reviewQueue", "admin.overview", "cooperativeAdmin.overview", "notifications.pendingCounts"],
  supportTickets: ["supportTickets.mine", "notifications.pendingCounts"],
  supportTicketMessages: ["supportTickets.mine", "notifications.pendingCounts"],
  cooperativeAssociationRequests: ["cooperativeAdmin.associationRequests", "notifications.pendingCounts", "admin.overview"],
  conversations: ["conversations.mine", "conversations.messages", "cooperativeAdmin.orderThreadStates", "notifications.pendingCounts"],
  conversationMessages: ["conversations.messages", "conversations.mine"],
  threadStates: ["conversations.mine", "cooperativeAdmin.orderThreadStates"],
  quotations: ["quotations.buyerMine", "quotations.sellerMine", "quotations.counts", "admin.overview", "cooperativeAdmin.overview", "notifications.pendingCounts"],
  products: ["marketplace.list", "marketplace.byId", "products.mine", "admin.overview", "cooperativeAdmin.overview", "notifications.pendingCounts"],
  cooperatives: ["admin.overview", "cooperativeAdmin.overview", "marketplace.list", "notifications.pendingCounts"],
};

/**
 * Queues that are not published (their tables are not readable by the
 * `authenticated` role as a whole, so Realtime could not authorize events).
 * They refresh through the polling fallback, window focus and notifications.
 */
export const POLLED_ONLY_QUERIES = [
  "account.verificationQueue",
  "officerApplications.pendingList",
  "notifications.pendingCounts",
];

/** How often the fallback poll runs while the socket is not live. */
export const REALTIME_FALLBACK_POLL_MS = 30_000;

export type RealtimeStatus = "idle" | "connecting" | "live" | "reconnecting" | "offline";

/** Maps a Supabase channel status (and browser connectivity) to the indicator state. */
export function nextRealtimeStatus(channelStatus: string, online: boolean, previous: RealtimeStatus): RealtimeStatus {
  if (!online) return "offline";
  if (channelStatus === "SUBSCRIBED") return "live";
  if (channelStatus === "CHANNEL_ERROR" || channelStatus === "TIMED_OUT" || channelStatus === "CLOSED") {
    return previous === "idle" ? "connecting" : "reconnecting";
  }
  return previous;
}

/** Poll only when the socket is not delivering events and the tab is visible. */
export function shouldPollFallback(status: RealtimeStatus, visible: boolean): boolean {
  return visible && status !== "live" && status !== "idle";
}

/** The connection-lost toast appears only after the socket has been down this long. */
export const CONNECTION_LOST_TOAST_DELAY_MS = 30_000;
export const CONNECTION_LOST_TOAST_ID = "realtime-connection-lost";
/** A separate bottom-centre toaster (App.tsx), so the toast never covers header buttons. */
export const CONNECTION_TOASTER_ID = "connection";

/** True while signed in and the socket is not delivering events. */
export function isConnectionLost(status: RealtimeStatus): boolean {
  return status === "reconnecting" || status === "offline";
}
