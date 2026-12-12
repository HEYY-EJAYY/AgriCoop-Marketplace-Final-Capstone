import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("terms of use and legal links", () => {
  const terms = readFileSync(new URL("./Terms.tsx", import.meta.url), "utf8");

  it("covers accounts, orders, payments, acceptable use and governing law without placeholders", () => {
    for (const heading of ["Accounts", "Orders, pickup and delivery", "Payments and refunds", "Acceptable use", "Changes and contact"]) expect(terms).toContain(heading);
    expect(terms).toContain("Republic of the Philippines");
    expect(terms).not.toMatch(/lorem|TODO|coming soon|\[to be/i);
  });

  it("is routed, titled, in the sitemap, in the footer and in the sign-up consent", () => {
    expect(readFileSync("client/src/App.tsx", "utf8")).toContain('path="/terms"');
    expect(readFileSync("client/src/lib/pageTitle.ts", "utf8")).toContain('"/terms": "Terms of use"');
    expect(readFileSync("server/_core/seo.ts", "utf8")).toContain('"/terms"');
    expect(readFileSync("client/src/components/AgriShell.tsx", "utf8")).toContain('href="/terms"');
    expect(readFileSync("client/src/pages/Auth.tsx", "utf8")).toContain('href="/terms"');
  });
});
