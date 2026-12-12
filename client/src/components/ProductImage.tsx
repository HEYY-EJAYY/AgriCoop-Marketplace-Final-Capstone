import {
  PRODUCT_IMAGE_PLACEHOLDER,
  PRODUCT_IMAGE_SIZES,
  imageOptimizerEnabled,
  optimizedImageSrc,
  optimizedImageSrcSet,
  resolveProductImageSrc,
} from "@/lib/productImages";
import { cn } from "@/lib/utils";
import React, { useEffect, useState } from "react";

type ProductImageProps = {
  src?: string | null;
  alt: string;
  productName?: string;
  width?: number;
  height?: number;
  className?: string;
  eager?: boolean;
  /** Responsive `sizes` for the optimized srcset (defaults to a single large photo). */
  sizes?: string;
};

/**
 * Shared product media. Never falls back to the marketing hero asset —
 * broken or missing photos use the default placeholder icon.
 *
 * A single transient failure (aborted request, cold storage, flaky network)
 * must not latch the placeholder forever: the image is retried once via a
 * remount before falling back, and the neutral background keeps the card
 * from looking empty while the real photo loads.
 */
export function ProductImage({
  src,
  alt,
  productName,
  width = 640,
  height = 384,
  className = "aspect-[4/3] w-full object-cover",
  eager = false,
  sizes = PRODUCT_IMAGE_SIZES,
}: ProductImageProps) {
  const resolved = resolveProductImageSrc(src, productName ?? alt);
  const [current, setCurrent] = useState(resolved);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setCurrent(resolved);
    setAttempt(0);
    setFailed(false);
  }, [resolved]);

  const displaySrc = failed ? PRODUCT_IMAGE_PLACEHOLDER : current;
  // First attempt goes through Vercel's image optimizer; the retry uses the original URL.
  const optimize = attempt === 0 && !failed && imageOptimizerEnabled();
  const imgSrc = optimize ? optimizedImageSrc(displaySrc, width, true) : displaySrc;
  const srcSet = optimize ? optimizedImageSrcSet(displaySrc, true) : undefined;

  return (
    <img
      key={attempt}
      src={imgSrc}
      srcSet={srcSet}
      sizes={srcSet ? sizes : undefined}
      alt={alt}
      width={width}
      height={height}
      loading={eager ? "eager" : "lazy"}
      fetchPriority={eager ? "high" : "auto"}
      decoding="async"
      className={cn("bg-[#edf2e7]", className)}
      data-testid="product-image"
      data-image-src={displaySrc}
      onError={() => {
        if (displaySrc === PRODUCT_IMAGE_PLACEHOLDER) return;
        if (attempt === 0) {
          setAttempt(1);
        } else {
          setFailed(true);
        }
      }}
    />
  );
}

export { PRODUCT_IMAGE_PLACEHOLDER };
