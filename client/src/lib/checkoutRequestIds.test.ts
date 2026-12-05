import { describe, expect, it } from "vitest";
import { checkoutGroupKey, requestIdFor } from "./checkoutRequestIds";

describe("checkout request ids", () => {
  it("keys a seller group by its exact contents, independent of item order", () => {
    expect(checkoutGroupKey(4, [{ productId: 9, quantity: 2 }, { productId: 3, quantity: 1 }]))
      .toBe(checkoutGroupKey(4, [{ productId: 3, quantity: 1 }, { productId: 9, quantity: 2 }]));
    expect(checkoutGroupKey(4, [{ productId: 3, quantity: 1 }]))
      .not.toBe(checkoutGroupKey(4, [{ productId: 3, quantity: 2 }]));
    expect(checkoutGroupKey(4, [{ productId: 3, quantity: 1 }]))
      .not.toBe(checkoutGroupKey(5, [{ productId: 3, quantity: 1 }]));
  });

  it("reuses the same id for a retry of the same group and makes a new one for a changed group", () => {
    const store = new Map<string, string>();
    let n = 0;
    const make = () => `id-${++n}`;
    const key = checkoutGroupKey(1, [{ productId: 2, quantity: 3 }]);
    expect(requestIdFor(store, key, make)).toBe("id-1");
    expect(requestIdFor(store, key, make)).toBe("id-1");
    expect(requestIdFor(store, checkoutGroupKey(1, [{ productId: 2, quantity: 4 }]), make)).toBe("id-2");
  });
});
