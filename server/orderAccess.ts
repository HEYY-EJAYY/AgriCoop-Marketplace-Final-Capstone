import type { AppRole } from "./authz";
import { isPaymentSettled } from "../shared/paymentMethods";

export type OrderAccessActor = {
  id: number;
  role: AppRole | string;
};

export function canViewOrder(
  actor: OrderAccessActor,
  order: { buyerId: number | null; sellerId: number | null },
): boolean {
  if (actor.role === "superadmin" || actor.role === "admin") return true;
  return actor.id === order.buyerId || actor.id === order.sellerId;
}

export function assertOrderPaidBeforeComplete(paymentStatus: string | null | undefined) {
  if (!isPaymentSettled(paymentStatus)) {
    throw new Error("Payment must be marked paid before this order can be completed.");
  }
}

export function isOnlinePaymentMethod(method: string | null | undefined): boolean {
  return method === "online" || method === "gcash";
}

/** Payment proof review is Admin / SuperAdmin only (sellers are read-only). */
export function canReviewOrderPaymentProof(
  actor: OrderAccessActor,
  order: { sellerId: number | null; cooperativeId: number | null },
  actorCooperativeId: number | null,
): boolean {
  if (actor.role === "superadmin") return true;
  if (actor.role === "admin" && actorCooperativeId !== null && order.cooperativeId === actorCooperativeId) {
    return true;
  }
  return false;
}


type PartyWithEmail = { id: number; email: string | null } & Record<string, unknown>;

/**
 * Buyers and sellers coordinate through in-app order chat, so they do not need
 * each other's email address. Staff (admin/superadmin) keep full party details.
 * The viewer's own email is left intact.
 */
export function redactCounterpartyEmails<T extends { buyer?: PartyWithEmail | null; seller?: PartyWithEmail | null }>(
  detail: T,
  actor: { id: number; role: AppRole },
): T {
  if (actor.role === "admin" || actor.role === "superadmin") return detail;
  const strip = (party: PartyWithEmail | null | undefined) =>
    party && party.id !== actor.id ? { ...party, email: null } : party;
  return { ...detail, buyer: strip(detail.buyer), seller: strip(detail.seller) };
}
