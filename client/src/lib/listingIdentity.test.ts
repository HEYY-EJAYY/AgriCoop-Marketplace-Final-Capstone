import { describe, expect, it } from "vitest";
import { listingIdentity } from "./listingIdentity";

const base = { id: 12, variety: "Lakatan", priceCents: 4500, unit: "kg", sellerId: 7 };

describe("listingIdentity", () => {
  it("includes variety, price, seller name and listing id", () => {
    expect(listingIdentity(base, "Maria Santos")).toBe("Lakatan · ₱45.00 / kg · Seller: Maria Santos · Listing #12");
  });

  it("distinguishes two same-name listings", () => {
    const a = listingIdentity(base, "Maria Santos");
    const b = listingIdentity({ ...base, id: 13, variety: "Saba", priceCents: 3000 }, "Maria Santos");
    expect(a).not.toBe(b);
  });

  it("falls back to the seller id and skips an empty variety", () => {
    expect(listingIdentity({ ...base, variety: "  " }, null)).toBe("₱45.00 / kg · Seller #7 · Listing #12");
  });
});
