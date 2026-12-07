import { describe, expect, it } from "vitest";
import { isPublicCatalogueQuery } from "./publicQueries";

describe("isPublicCatalogueQuery", () => {
  it("only public marketplace reads skip the session wait", () => {
    expect(isPublicCatalogueQuery({ type: "query", path: "marketplace.byId" })).toBe(true);
    expect(isPublicCatalogueQuery({ type: "query", path: "marketplace.list" })).toBe(true);
    expect(isPublicCatalogueQuery({ type: "query", path: "marketplace.categories" })).toBe(true);
    expect(isPublicCatalogueQuery({ type: "mutation", path: "marketplace.byId" })).toBe(false);
    expect(isPublicCatalogueQuery({ type: "query", path: "orders.buyerMine" })).toBe(false);
    expect(isPublicCatalogueQuery({ type: "query", path: "marketplace.byIdx" })).toBe(false);
    expect(isPublicCatalogueQuery({ type: "query", path: "products.mine" })).toBe(false);
  });
});
