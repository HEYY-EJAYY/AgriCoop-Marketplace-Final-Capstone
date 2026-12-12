/** Default icon when a listing has no photo or the photo fails to load. Never the hero banner. */
export const PRODUCT_IMAGE_PLACEHOLDER = "/images/product-default.svg";

/** Hero / marketing assets that must never be used as product media. */
export const FORBIDDEN_PRODUCT_IMAGE_PATHS = [
  "/images/hero-banner",
  "/images/hero-banner-800.webp",
  "/images/hero-banner-1200.webp",
  "hero-banner",
] as const;

const localCatalog: Array<{ match: RegExp; src: string }> = [
  { match: /mango/i, src: "/images/Manggo.webp" },
  { match: /banana/i, src: "/images/Banana.webp" },
  { match: /pineapple/i, src: "/images/Pineapple.webp" },
  { match: /sugarcane/i, src: "/images/Sugarcane.webp" },
  { match: /coffee/i, src: "/images/Coffee%20Beans.webp" },
  { match: /coconut/i, src: "/images/Coconut.webp" },
  { match: /cassava/i, src: "/images/Cassava%20Roots.webp" },
  { match: /cacao/i, src: "/images/Cacao.webp" },
  { match: /corn/i, src: "/images/Corn.webp" },
  { match: /rice/i, src: "/images/Rice.webp" },
];

export function isForbiddenProductImageUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  return FORBIDDEN_PRODUCT_IMAGE_PATHS.some(fragment => lower.includes(fragment.toLowerCase()));
}

export function getProductImageUrl(productName: string) {
  return localCatalog.find(({ match }) => match.test(productName))?.src ?? PRODUCT_IMAGE_PLACEHOLDER;
}

/**
 * Prefer the listing's own Storage/public URL.
 * Do NOT rewrite to Supabase Image Transformation (`/render/image/`) — that endpoint
 * returns 403 on this project and previously caused every card to fall back to the hero.
 */
export function optimizeListingImageUrl(
  url: string | null | undefined,
  fallbackName: string,
  _width = 640,
  _height = 480,
) {
  return resolveProductImageSrc(url, fallbackName);
}

export function resolveProductImageSrc(url: string | null | undefined, fallbackName: string) {
  const raw = (url && url.trim()) || "";
  if (!raw || isForbiddenProductImageUrl(raw)) {
    return getProductImageUrl(fallbackName);
  }
  try {
    // Absolute URL or site-relative path — keep as-is (object/public Storage URLs work).
    const parsed = new URL(raw, "https://agricoop.local");
    if (parsed.pathname.includes("/storage/v1/render/image/")) {
      // Repair any already-rewritten broken transform URLs back to object/public.
      parsed.pathname = parsed.pathname.replace("/storage/v1/render/image/", "/storage/v1/object/");
      parsed.search = "";
      return parsed.toString();
    }
  } catch {
    /* keep raw */
  }
  return raw;
}

/** Widths Vercel Image Optimization is configured for (vercel.json "images.sizes"). */
export const OPTIMIZED_IMAGE_WIDTHS = [320, 640, 960] as const;

/**
 * Vercel Image Optimization (`/_vercel/image`) for Supabase Storage photos: resized and served as
 * AVIF/WebP from Vercel's edge cache. Only on Vercel builds (the endpoint does not exist locally)
 * and only for `*.supabase.co/storage/v1/object/public/` URLs (vercel.json remotePatterns).
 * Anything else, including bundled /images/*, is returned unchanged.
 */
export function optimizedImageSrc(src: string, width: number, enabled: boolean): string {
  if (!enabled) return src;
  try {
    const parsed = new URL(src);
    if (parsed.protocol !== "https:" || !parsed.hostname.endsWith(".supabase.co") || !parsed.pathname.startsWith("/storage/v1/object/public/")) return src;
  } catch {
    return src;
  }
  // Only configured widths are accepted by the optimizer; round up to the next one.
  const w = OPTIMIZED_IMAGE_WIDTHS.find(size => size >= width) ?? OPTIMIZED_IMAGE_WIDTHS[OPTIMIZED_IMAGE_WIDTHS.length - 1];
  return `/_vercel/image?url=${encodeURIComponent(src)}&w=${w}&q=70`;
}

export function optimizedImageSrcSet(src: string, enabled: boolean): string | undefined {
  const first = optimizedImageSrc(src, OPTIMIZED_IMAGE_WIDTHS[0], enabled);
  if (first === src) return undefined;
  return OPTIMIZED_IMAGE_WIDTHS.map(w => `${optimizedImageSrc(src, w, enabled)} ${w}w`).join(", ");
}

/** Build-time flag: true only for builds running on Vercel (see vite.config.ts). */
export const imageOptimizerEnabled = (): boolean => import.meta.env?.VITE_IMAGE_OPTIMIZER === "1";

export const PRODUCT_IMAGE_SIZES = "(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 640px";
