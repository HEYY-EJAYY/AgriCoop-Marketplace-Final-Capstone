import type { Express } from "express";
import { getCooperatives, getMarketplace, withRequestDatabaseScope } from "../db";

const STATIC_PATHS = ["/", "/marketplace", "/about", "/privacy", "/terms"];

function siteOrigin(): string {
  const configured = process.env.APP_URL?.trim().replace(/\/+$/, "");
  return configured && /^https?:\/\//.test(configured) ? configured : "https://agricoop-marketplace-final-capstone.vercel.app";
}

const xmlEscape = (value: string) => value.replace(/[<>&'"]/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", "\"": "&quot;" })[c] as string);

export function buildSitemapXml(origin: string, entries: Array<{ path: string; lastmod?: Date | null }>): string {
  const urls = entries.map(({ path, lastmod }) =>
    `  <url><loc>${xmlEscape(origin + path)}</loc>${lastmod ? `<lastmod>${lastmod.toISOString().slice(0, 10)}</lastmod>` : ""}</url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}

/** Public, crawlable pages only: home, marketplace, info pages, listed products and active cooperatives. */
export function registerSeoRoutes(app: Express) {
  app.get(["/api/sitemap.xml", "/sitemap.xml"], async (_req, res) => {
    const origin = siteOrigin();
    const entries: Array<{ path: string; lastmod?: Date | null }> = STATIC_PATHS.map(path => ({ path }));
    try {
      await withRequestDatabaseScope(null, async () => {
        const listings = await getMarketplace();
        for (const row of listings as Array<{ product: { id: number; updatedAt?: Date | null } }>) {
          entries.push({ path: `/products/${row.product.id}`, lastmod: row.product.updatedAt ?? null });
        }
        const coops = await getCooperatives();
        for (const coop of coops as Array<{ normalizedName: string | null; updatedAt?: Date | null }>) {
          if (coop.normalizedName) entries.push({ path: `/cooperatives/${encodeURIComponent(coop.normalizedName)}`, lastmod: coop.updatedAt ?? null });
        }
      });
    } catch (error) {
      console.error("[sitemap] dynamic entries unavailable", error instanceof Error ? error.name : "UnknownError");
    }
    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
    res.status(200).send(buildSitemapXml(origin, entries));
  });
}
