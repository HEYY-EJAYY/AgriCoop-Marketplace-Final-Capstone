import { describe, expect, it } from "vitest";
import {
  FORBIDDEN_PRODUCT_IMAGE_PATHS,
  PRODUCT_IMAGE_PLACEHOLDER,
  isForbiddenProductImageUrl,
  resolveProductImageSrc,
} from "./productImages";

describe("productImages", () => {
  it("never treats the marketing hero as a valid product image", () => {
    for (const path of FORBIDDEN_PRODUCT_IMAGE_PATHS) {
      expect(isForbiddenProductImageUrl(path)).toBe(true);
      expect(resolveProductImageSrc(path, "Unknown crop")).toBe(PRODUCT_IMAGE_PLACEHOLDER);
    }
    expect(resolveProductImageSrc("/images/hero-banner-1200.webp", "Rice")).not.toContain("hero-banner");
  });

  it("keeps each listing's own Storage object URL without render transforms", () => {
    const a = "https://adxprwseqawqrwuijata.supabase.co/storage/v1/object/public/product-images/products/1/a.jpg";
    const b = "https://adxprwseqawqrwuijata.supabase.co/storage/v1/object/public/product-images/products/2/b.jpg";
    expect(resolveProductImageSrc(a, "A")).toBe(a);
    expect(resolveProductImageSrc(b, "B")).toBe(b);
    expect(resolveProductImageSrc(a, "A")).not.toBe(resolveProductImageSrc(b, "B"));
  });

  it("repairs broken /render/image/ URLs back to object/public", () => {
    const broken =
      "https://adxprwseqawqrwuijata.supabase.co/storage/v1/render/image/public/product-images/products/1/a.jpg?width=640";
    const fixed = resolveProductImageSrc(broken, "Cassava");
    expect(fixed).toContain("/storage/v1/object/");
    expect(fixed).not.toContain("/render/image/");
    expect(fixed).not.toContain("hero-banner");
  });

  it("uses the default placeholder when a listing has no image", () => {
    expect(resolveProductImageSrc(null, "Mystery")).toBe(PRODUCT_IMAGE_PLACEHOLDER);
    expect(resolveProductImageSrc("", "Mystery")).toBe(PRODUCT_IMAGE_PLACEHOLDER);
  });
});

describe("Vercel image optimization", () => {
  const photo = "https://adxprwseqawqrwuijata.supabase.co/storage/v1/object/public/product-images/catalog/65-sugarcane.webp";

  it("rewrites only Supabase public Storage photos, and only when enabled", async () => {
    const { optimizedImageSrc } = await import("./productImages");
    expect(optimizedImageSrc(photo, 640, false)).toBe(photo);
    expect(optimizedImageSrc(photo, 640, true)).toBe(`/_vercel/image?url=${encodeURIComponent(photo)}&w=640&q=70`);
    expect(optimizedImageSrc("/images/Rice.webp", 640, true)).toBe("/images/Rice.webp");
    expect(optimizedImageSrc("https://evil.example/storage/v1/object/public/x.png", 640, true)).toBe("https://evil.example/storage/v1/object/public/x.png");
  });

  it("only asks for configured widths (rounds up)", async () => {
    const { optimizedImageSrc, optimizedImageSrcSet } = await import("./productImages");
    expect(optimizedImageSrc(photo, 160, true)).toContain("&w=320&");
    expect(optimizedImageSrc(photo, 4000, true)).toContain("&w=960&");
    expect(optimizedImageSrcSet(photo, true)).toMatch(/320w, .*640w, .*960w$/);
    expect(optimizedImageSrcSet("/images/Rice.webp", true)).toBeUndefined();
  });

  it("matches vercel.json image sizes and remote pattern", async () => {
    const { OPTIMIZED_IMAGE_WIDTHS } = await import("./productImages");
    const { readFileSync } = await import("node:fs");
    const vercel = JSON.parse(readFileSync("vercel.json", "utf8"));
    expect(vercel.images.sizes).toEqual([...OPTIMIZED_IMAGE_WIDTHS]);
    expect(vercel.images.remotePatterns[0]).toMatchObject({ hostname: "*.supabase.co", pathname: "/storage/v1/object/public/**" });
  });
});
