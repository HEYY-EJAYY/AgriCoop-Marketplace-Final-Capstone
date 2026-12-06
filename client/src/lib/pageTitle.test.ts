import { describe, expect, it } from "vitest";
import { SITE_TITLE, pageTitleFor } from "./pageTitle";

describe("pageTitleFor", () => {
  it("keeps the site title on the home page", () => {
    expect(pageTitleFor("/")).toBe(SITE_TITLE);
  });

  it("names static routes", () => {
    expect(pageTitleFor("/marketplace")).toBe("Marketplace | AgriCoop");
    expect(pageTitleFor("/admin/audit-logs")).toBe("Audit logs | AgriCoop");
    expect(pageTitleFor("/checkout/")).toBe("Checkout | AgriCoop");
    expect(pageTitleFor("/privacy")).toBe("Privacy notice | AgriCoop");
  });

  it("names dynamic routes", () => {
    expect(pageTitleFor("/products/65")).toBe("Product details | AgriCoop");
    expect(pageTitleFor("/orders/12")).toBe("Order details | AgriCoop");
    expect(pageTitleFor("/cooperatives/some-coop")).toBe("Cooperative | AgriCoop");
  });

  it("treats unknown paths as not found", () => {
    expect(pageTitleFor("/no-such-page")).toBe("Page not found | AgriCoop");
    expect(pageTitleFor("/products/1/extra")).toBe("Page not found | AgriCoop");
  });
});
