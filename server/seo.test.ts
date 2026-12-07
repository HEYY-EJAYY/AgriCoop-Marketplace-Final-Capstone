import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildSitemapXml } from "./_core/seo";

describe("SEO", () => {
  it("builds a valid sitemap with escaped absolute URLs", () => {
    const xml = buildSitemapXml("https://agricoop.example", [
      { path: "/" },
      { path: "/products/7", lastmod: new Date("2026-12-01T10:00:00Z") },
      { path: "/cooperatives/a%20%26%20b" },
    ]);
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain("<loc>https://agricoop.example/</loc>");
    expect(xml).toContain("<loc>https://agricoop.example/products/7</loc><lastmod>2026-12-01</lastmod>");
    expect(xml).not.toMatch(/&(?!amp;|lt;|gt;|apos;|quot;)/);
  });

  it("ships share tags, robots.txt and the share image", () => {
    const html = readFileSync("client/index.html", "utf8");
    for (const tag of ['property="og:title"', 'property="og:description"', 'property="og:image"', 'name="twitter:card"', 'name="description"']) {
      expect(html).toContain(tag);
    }
    const robots = readFileSync("client/public/robots.txt", "utf8");
    expect(robots).toContain("Sitemap: https://agricoop-marketplace-final-capstone.vercel.app/sitemap.xml");
    expect(robots).toMatch(/Disallow: \/api\//);
    expect(robots).toMatch(/Disallow: \/checkout/);
    expect(readFileSync("client/public/og-image.jpg").length).toBeGreaterThan(10_000);
  });
});
