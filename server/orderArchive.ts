import { TRPCError } from "@trpc/server";
import { isFinishedOrderStatus } from "../shared/orderLifecycle";

/** Ensures every requested order id was returned from a buyer-scoped query. */
export function assertBuyerOwnsOrders(orderIds: number[], ownedRows: readonly { id: number }[]) {
  if (ownedRows.length !== orderIds.length) {
    throw new TRPCError({ code: "FORBIDDEN", message: "You can only manage your own orders." });
  }
  const owned = new Set(ownedRows.map(row => row.id));
  if (orderIds.some(id => !owned.has(id))) {
      throw new TRPCError({ code: "FORBIDDEN", message: "You can only manage your own orders." });
  }
}

/** Active orders must stay visible to every party; only finished orders can be archived. */
export function assertOrdersCanBeArchived(rows: readonly { id: number; status: string }[]) {
  const active = rows.filter(row => !isFinishedOrderStatus(row.status));
  if (active.length) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Only completed or cancelled orders can be archived. Still active: ${active.map(row => `#${row.id}`).join(", ")}.`,
    });
  }
}
