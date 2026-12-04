import { describe, expect, it } from "vitest";
import { realtimeRowFilter } from "./realtimeFilters";

describe("realtimeRowFilter", () => {
  it("limits buyers and sellers to their own users row", () => {
    expect(realtimeRowFilter("users", "buyer", 42)).toBe("id=eq.42");
    expect(realtimeRowFilter("users", "seller", 7)).toBe("id=eq.7");
    expect(realtimeRowFilter("users", undefined, 7)).toBe("id=eq.7");
  });

  it("leaves staff and other tables unfiltered", () => {
    expect(realtimeRowFilter("users", "admin", 1)).toBeUndefined();
    expect(realtimeRowFilter("users", "superadmin", 1)).toBeUndefined();
    expect(realtimeRowFilter("orders", "buyer", 42)).toBeUndefined();
  });
});
