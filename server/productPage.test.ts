import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { injectProductHead } from "./_core/productPage";

const template = readFileSync("client/index.html", "utf8");

describe("product page HTML", () => {
  const html = injectProductHead(template, {
    origin: "https://agricoop.example",
    id: 65,
    name: 'Sugarcane "Premium" <fresh>',
    description: "Sweet\nfresh cane from Bukidnon farms.",
    imageSrc: "https://x.supabase.co/storage/v1/object/public/product-images/catalog/65-sugarcane.webp",
  });

  it("preloads the product photo before scripts run", () => {
    expect(html).toContain('<link rel="preload" as="image" href="https://x.supabase.co/storage/v1/object/public/product-images/catalog/65-sugarcane.webp" fetchpriority="high" />');
    expect(html.indexOf('rel="preload" as="image"')).toBeLessThan(html.indexOf("</head>"));
  });

  it("sets per-product title and share tags, escaped", () => {
    expect(html).toContain("<title>Sugarcane &quot;Premium&quot; &lt;fresh&gt; | AgriCoop</title>");
    expect(html).toContain('<meta property="og:url" content="https://agricoop.example/products/65"');
    expect(html).toContain('<meta property="og:image" content="https://x.supabase.co/storage/v1/object/public/product-images/catalog/65-sugarcane.webp"');
    expect(html).toContain('<meta name="description" content="Sweet fresh cane from Bukidnon farms."');
    expect(html).not.toMatch(/og:image:width/);
    expect(html).not.toContain("<fresh>");
  });

  it("makes site-relative images absolute for sharing", () => {
    const local = injectProductHead(template, { origin: "https://agricoop.example", id: 1, name: "Rice", description: "", imageSrc: "/images/Rice.webp" });
    expect(local).toContain('<meta property="og:image" content="https://agricoop.example/images/Rice.webp"');
    expect(local).toContain('href="/images/Rice.webp"');
    expect(local).toContain("Buy Rice directly from cooperative farmers on AgriCoop.");
  });

  it("is routed before the SPA fallback and the template ships with the function", () => {
    const config = JSON.parse(readFileSync("vercel.json", "utf8")) as { rewrites: Array<{ source: string }>; functions: Record<string, { includeFiles?: string }> };
    const idx = (s: string) => config.rewrites.findIndex(r => r.source === s);
    expect(idx("/products/:id")).toBeGreaterThanOrEqual(0);
    expect(idx("/products/:id")).toBeLessThan(idx("/(.*)"));
    expect(config.functions["api/index.ts"].includeFiles).toBe("dist/public/{app,index}.html");
  });
  it("preloads the optimized responsive photo on Vercel", () => {
    const photo = "https://adxprwseqawqrwuijata.supabase.co/storage/v1/object/public/product-images/catalog/65-sugarcane.webp";
    const optimized = injectProductHead(template, { origin: "https://agricoop.example", id: 65, name: "Sugarcane", description: "", imageSrc: photo, optimizeImages: true });
    expect(optimized).toContain('href="/_vercel/image?url=');
    expect(optimized).toContain("imagesrcset=");
    expect(optimized).toContain("320w");
    const plain = injectProductHead(template, { origin: "https://agricoop.example", id: 65, name: "Sugarcane", description: "", imageSrc: photo, optimizeImages: false });
    expect(plain).toContain(`<link rel="preload" as="image" href="${photo}"`);
  });
});
