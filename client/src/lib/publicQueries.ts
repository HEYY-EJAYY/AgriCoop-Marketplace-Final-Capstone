/**
 * Public catalogue reads (marketplace.*) don't depend on who is signed in (they are public procedures,
 * cached publicly at the edge), so they are sent without waiting for the session to initialise.
 * Everything else, including every mutation, still waits and carries the access token.
 */
export function isPublicCatalogueQuery(op: { type: string; path: string }): boolean {
  return op.type === "query" && /^marketplace\.(list|byId|categories)$/.test(op.path);
}
