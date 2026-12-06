/**
 * Checkout idempotency keys. One uuid per seller group, keyed by the group's
 * exact contents, so a retry after a network error (or a second click that
 * slips past the client guard) reuses the same id and the server returns the
 * order it already created. Changing the cart produces a new key.
 */
export function checkoutGroupKey(sellerId: number, items: Array<{ productId: number; quantity: number }>): string {
  const parts = [...items]
    .sort((a, b) => a.productId - b.productId)
    .map(item => `${item.productId}x${item.quantity}`);
  return `${sellerId}:${parts.join(",")}`;
}

export function requestIdFor(
  store: Map<string, string>,
  key: string,
  makeId: () => string = () => crypto.randomUUID(),
): string {
  const existing = store.get(key);
  if (existing) return existing;
  const id = makeId();
  store.set(key, id);
  return id;
}
