export type ListingIdentityInput = {
  id: number;
  variety?: string | null;
  priceCents: number;
  unit: string;
  sellerId: number | null;
};

const peso = (cents: number) =>
  new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(cents / 100);

/**
 * One-line summary that tells apart listings sharing a product name
 * (e.g. several "Banana" listings): variety, price per unit, seller and id.
 */
export function listingIdentity(product: ListingIdentityInput, sellerName?: string | null): string {
  const parts: string[] = [];
  const variety = product.variety?.trim();
  if (variety) parts.push(variety);
  parts.push(`${peso(product.priceCents)} / ${product.unit}`);
  const seller = sellerName?.trim();
  parts.push(seller ? `Seller: ${seller}` : product.sellerId != null ? `Seller #${product.sellerId}` : "Seller unknown");
  parts.push(`Listing #${product.id}`);
  return parts.join(" · ");
}
