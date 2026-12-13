import fs from "node:fs";
import path from "node:path";
import type { Express, Request } from "express";
import { getMarketplaceProduct, withRequestDatabaseScope } from "../db";
import { PRODUCT_IMAGE_SIZES, optimizedImageSrc, optimizedImageSrcSet, resolveProductImageSrc } from "../../client/src/lib/productImages";

/**
 * Product pages are the same single-page app, but the HTML is served by the server so the
 * browser learns the product photo (the LCP element) from the first response instead of after
 * JS → data → render. Also gives each product its own title and share tags.
 * Any failure falls back to the unmodified page.
 */
const PRODUCT_PATH = /^\/products\/(\d{1,9})\/?$/;

let cachedTemplate: string | null = null;

/** The empty SPA shell. index.html holds the prerendered home page, so app.html comes first. */
export function templateCandidates(): string[] {
  const roots = [
    path.resolve(process.cwd(), "dist", "public"),
    path.resolve(import.meta.dirname ?? ".", "public"),
    path.resolve(import.meta.dirname ?? ".", "..", "..", "dist", "public"),
  ];
  return [...roots.map(root => path.join(root, "app.html")), ...roots.map(root => path.join(root, "index.html"))];
}

async function loadTemplate(req: Request): Promise<string | null> {
  if (cachedTemplate) return cachedTemplate;
  for (const file of templateCandidates()) {
    try {
      if (fs.existsSync(file)) return (cachedTemplate = fs.readFileSync(file, "utf8"));
    } catch { /* try next */ }
  }
  // Last resort: the static SPA shell of this same deployment.
  try {
    const host = req.get("x-forwarded-host") ?? req.get("host");
    if (!host) return null;
    const response = await fetch(`https://${host}/app.html`, { signal: AbortSignal.timeout(3000) });
    if (!response.ok) return null;
    const text = await response.text();
    return text.includes('<div id="root"></div>') ? (cachedTemplate = text) : null;
  } catch {
    return null;
  }
}

const attr = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function setMeta(html: string, selector: RegExp, value: string): string {
  return html.replace(selector, (_m, before: string) => `${before}${attr(value)}"`);
}

export function injectProductHead(template: string, input: { origin: string; id: number; name: string; description: string; imageSrc: string; optimizeImages?: boolean }): string {
  const title = `${input.name} | AgriCoop`;
  const description = input.description.replace(/\s+/g, " ").trim().slice(0, 200) || `Buy ${input.name} directly from cooperative farmers on AgriCoop.`;
  const absoluteImage = /^https?:\/\//.test(input.imageSrc) ? input.imageSrc : `${input.origin}${input.imageSrc.startsWith("/") ? "" : "/"}${input.imageSrc}`;
  const pageUrl = `${input.origin}/products/${input.id}`;
  let html = template.replace(/<title>[^<]*<\/title>/, `<title>${attr(title)}</title>`);
  html = setMeta(html, /(<meta name="description" content=")[^"]*"/, description);
  html = setMeta(html, /(<meta property="og:title" content=")[^"]*"/, title);
  html = setMeta(html, /(<meta property="og:description" content=")[^"]*"/, description);
  html = setMeta(html, /(<meta property="og:url" content=")[^"]*"/, pageUrl);
  html = setMeta(html, /(<meta property="og:image" content=")[^"]*"/, absoluteImage);
  html = setMeta(html, /(<meta property="og:image:alt" content=")[^"]*"/, input.name);
  html = setMeta(html, /(<meta name="twitter:title" content=")[^"]*"/, title);
  html = setMeta(html, /(<meta name="twitter:description" content=")[^"]*"/, description);
  html = setMeta(html, /(<meta name="twitter:image" content=")[^"]*"/, absoluteImage);
  html = html.replace(/<meta property="og:image:(width|height)" content="[^"]*" \/>\s*/g, "");
  const optimize = input.optimizeImages ?? Boolean(process.env.VERCEL);
  const srcSet = optimizedImageSrcSet(input.imageSrc, optimize);
  const preload = srcSet
    ? `<link rel="preload" as="image" href="${attr(optimizedImageSrc(input.imageSrc, 640, true))}" imagesrcset="${attr(srcSet)}" imagesizes="${attr(PRODUCT_IMAGE_SIZES)}" fetchpriority="high" />`
    : `<link rel="preload" as="image" href="${attr(input.imageSrc)}" fetchpriority="high" />`;
  return html.replace("</head>", `    ${preload}\n  </head>`);
}

function siteOrigin(): string {
  const configured = process.env.APP_URL?.trim().replace(/\/+$/, "");
  return configured && /^https?:\/\//.test(configured) ? configured : "https://agricoop-marketplace-final-capstone.vercel.app";
}

/** Register before the static/SPA fallback. Vercel reaches it as /api/product-page/:id (see vercel.json). */
export function registerProductPageRoute(app: Express) {
  app.get(["/products/:id", "/api/product-page/:id"], async (req, res, next) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0 || (!PRODUCT_PATH.test(req.path) && !req.path.startsWith("/api/product-page/"))) return next();
    const template = await loadTemplate(req);
    if (!template) return next();
    let html = template;
    try {
      const listing = await withRequestDatabaseScope(null, () => getMarketplaceProduct(id));
      if (listing) {
        const { product } = listing as { product: { name: string; description?: string | null; imageUrls?: string[] | null; primaryImageUrl?: string | null } };
        const first = product.imageUrls?.length ? product.imageUrls[0] : product.primaryImageUrl ?? null;
        html = injectProductHead(template, {
          origin: siteOrigin(),
          id,
          name: product.name,
          description: product.description ?? "",
          imageSrc: resolveProductImageSrc(first, product.name),
        });
      }
    } catch (error) {
      console.error("[product-page] head injection skipped", error instanceof Error ? error.name : "UnknownError");
    }
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=300, stale-while-revalidate=86400");
    res.status(200).send(html);
  });
}
