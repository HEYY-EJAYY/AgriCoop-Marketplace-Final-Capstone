import { describe, expect, it } from "vitest";
import { buyerOrderTab, canPartyCancelOrder, cashDueLabel, countByTab, quotationTab, sellerQueueTab } from "./orderLifecycle";

const order = (status: string, paymentMethod: string, paymentStatus = "pending") => ({ status, paymentMethod, paymentStatus });

describe("buyerOrderTab", () => {
  it.each([
    [order("submitted", "online_auto"), "to_pay"],
    [order("confirmed", "online", "failed"), "to_pay"],
    [order("submitted", "online", "awaiting_verification"), "to_confirm"],
    [order("submitted", "online_auto", "paid"), "to_confirm"],
    [order("submitted", "cash_pickup"), "to_confirm"],
    [order("confirmed", "cash_pickup"), "to_ship"],
    [order("ready", "cash_delivery"), "to_receive"],
    [order("completed", "cash_pickup", "paid"), "completed"],
    [order("cancelled", "online_auto"), "cancelled"],
  ])("puts %o in one tab", (row, tab) => { expect(buyerOrderTab(row)).toBe(tab); });

  it("never puts a cash order in To Pay", () => {
    for (const status of ["submitted", "confirmed", "ready", "completed", "cancelled"]) {
      expect(buyerOrderTab(order(status, "cash_pickup"))).not.toBe("to_pay");
    }
  });
});

describe("seller and quotation tabs", () => {
  it("maps every order status to one queue tab", () => {
    expect(["submitted", "confirmed", "ready", "completed", "cancelled"].map(sellerQueueTab))
      .toEqual(["needs_action", "preparing", "ready", "completed", "cancelled"]);
  });
  it("counts rows per tab", () => {
    expect(countByTab(["requested", "requested", "declined"], quotationTab)).toEqual({ requested: 2, declined: 1 });
  });
});

describe("cash labels and cancelling", () => {
  it("says when cash is due instead of Pending", () => {
    expect(cashDueLabel(order("confirmed", "cash_pickup"))).toBe("Pay at pickup");
    expect(cashDueLabel(order("ready", "cash_delivery"))).toBe("Pay on delivery");
    expect(cashDueLabel(order("ready", "cash_pickup", "paid"))).toBeNull();
    expect(cashDueLabel(order("cancelled", "cash_pickup"))).toBeNull();
    expect(cashDueLabel(order("submitted", "online_auto"))).toBeNull();
  });
  it("lets buyers cancel before approval and sellers decline until completion", () => {
    expect(["submitted", "confirmed", "ready"].map(s => canPartyCancelOrder("buyer", s))).toEqual([true, false, false]);
    expect(["submitted", "confirmed", "ready", "completed", "cancelled"].map(s => canPartyCancelOrder("seller", s))).toEqual([true, true, true, false, false]);
  });
});
