import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("performance guards (Lighthouse: CLS and LCP)", () => {
  it("marketplace shows skeleton cards in the real grid while loading (no layout jump)", () => {
    const page = read("../pages/Marketplace.tsx");
    expect(page).toContain('data-testid="listing-skeletons"');
    expect(page).toMatch(/<div className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6" role="status"/);
    expect(page).toContain('<div className="aspect-[4/3] w-full animate-pulse bg-[#edf2e7]" />');
    expect(page).not.toContain('grid min-h-80 place-items-center');
  });

  it("product page reserves the page height while loading so the footer does not jump", () => {
    expect(read("../pages/ProductDetails.tsx")).toContain("min-h-[120vh] place-content-start");
  });

  it("builds always use React's production build and preconnect to Supabase", () => {
    const pkg = JSON.parse(read("../../../package.json"));
    expect(pkg.scripts.build.startsWith("cross-env NODE_ENV=production vite build")).toBe(true);
    const vite = read("../../../vite.config.ts");
    expect(vite).toContain('rel: "preconnect", href: origin');
    // React must stay in the main graph (splitting it crashed production before).
    expect(vite).not.toMatch(/return "react"|react-dom"\)\) return/);
  });

  it("preloads the marketplace and product page route chunks from the HTML (LCP)", () => {
    const vite = read("../../../vite.config.ts");
    expect(vite).toContain('const PRELOADED_ROUTES = ["client/src/pages/Marketplace.tsx", "client/src/pages/ProductDetails.tsx"];');
    expect(vite).toContain('rel: "modulepreload"');
    expect(vite).toContain("const plugins = [react(), tailwindcss(), supabasePreconnect, routePreload];");
  });
});
