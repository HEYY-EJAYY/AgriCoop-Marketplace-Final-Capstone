import { TRPCError } from "@trpc/server";
import { and, eq, inArray } from "drizzle-orm";
import { orderEvents, orderHistory, orders, transactions } from "../drizzle/pg-schema";
import { cancellationNeedsOfficer, canPartyCancelOrder } from "../shared/orderLifecycle";
import type { getDb } from "./db";
import { canCancelOrderPayment, canTransitionOrder } from "./marketplaceRules";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export type PartyCancellationResult = {
  outcome: "cancelled" | "officer_review";
  order: typeof orders.$inferSelect;
  /** False when the same request was already sent, so nobody is notified twice. */
  notify: boolean;
};

export const CANCELLATION_REQUESTED_EVENT = "cancellation_requested";

/**
 * A buyer cancels, or a seller declines, their own order. The order is cancelled for every party.
 * If money is involved the order stays open and an officer is asked to settle the refund first.
 * Reserved stock is released by the status change: only open orders reserve stock.
 */
export async function cancelOrderAsParty(
  db: Db,
  input: { orderId: number; actorId: number; party: "buyer" | "seller"; reason: string },
): Promise<PartyCancellationResult> {
  const [order] = await db.select().from(orders).where(eq(orders.id, input.orderId)).for("update");
  const ownerId = input.party === "buyer" ? order?.buyerId : order?.sellerId;
  if (!order || ownerId !== input.actorId) {
    throw new TRPCError({ code: "NOT_FOUND", message: "This order could not be found." });
  }
  if (!canPartyCancelOrder(input.party, order.status) || !canTransitionOrder(order.status, "cancelled")) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: order.status === "completed" || order.status === "cancelled"
        ? "This order is already completed or cancelled and cannot be changed."
        : "This order is already approved. Message the seller or the cooperative officer to cancel it.",
    });
  }

  if (cancellationNeedsOfficer(order.paymentStatus)) {
    const existing = await db.select({ id: orderHistory.id }).from(orderHistory).where(and(
      eq(orderHistory.orderId, order.id),
      eq(orderHistory.eventType, CANCELLATION_REQUESTED_EVENT),
      eq(orderHistory.actorUserId, input.actorId),
    )).limit(1);
    if (existing.length) return { outcome: "officer_review", order, notify: false };
    await db.insert(orderEvents).values({
      orderId: order.id, actorUserId: input.actorId, action: CANCELLATION_REQUESTED_EVENT,
      fromStatus: order.status, toStatus: order.status, note: input.reason,
    });
    await db.insert(orderHistory).values({
      orderId: order.id, actorUserId: input.actorId, eventType: CANCELLATION_REQUESTED_EVENT,
      fromValue: order.status, toValue: order.status, note: input.reason,
    });
    return { outcome: "officer_review", order, notify: true };
  }

  const [transaction] = await db.select().from(transactions).where(eq(transactions.orderId, order.id)).for("update");
  const paymentStatus = order.paymentStatus === "F2F-pending-confirmation" ? "pending" : order.paymentStatus;
  if (!transaction || !canCancelOrderPayment(paymentStatus, order.paymentStatus, transaction.status)) {
    throw new TRPCError({ code: "CONFLICT", message: "The payment for this order must be settled by a cooperative officer first." });
  }
  const updated = await db.update(orders).set({ status: "cancelled" })
    .where(and(eq(orders.id, order.id), inArray(orders.status, ["submitted", "confirmed", "ready"])))
    .returning({ id: orders.id });
  if (updated.length !== 1) {
    throw new TRPCError({ code: "CONFLICT", message: "This order changed while it was being cancelled. Refresh and try again." });
  }
  await db.insert(orderEvents).values([
    {
      orderId: order.id, actorUserId: input.actorId, action: "stock_reservation_released",
      fromStatus: order.status, toStatus: "cancelled",
      note: "Cancellation released the open-order stock reservation.",
    },
    {
      orderId: order.id, actorUserId: input.actorId, action: "status_change",
      fromStatus: order.status, toStatus: "cancelled", note: input.reason,
    },
  ]);
  await db.insert(orderHistory).values({
    orderId: order.id, actorUserId: input.actorId, eventType: "order_status",
    fromValue: order.status, toValue: "cancelled", note: input.reason,
  });
  return { outcome: "cancelled", order, notify: true };
}
