/**
 * Supabase Realtime sends the full changed row to every subscriber whose RLS
 * allows SELECT. Buyers and sellers only need change signals for their own
 * account row, so their `users` subscription is filtered to their own id; this
 * keeps other users' emails, phones and addresses out of their websocket.
 * Staff dashboards still listen to every user row they manage.
 */
export function realtimeRowFilter(table: string, role: string | null | undefined, userId: number): string | undefined {
  if (table !== "users") return undefined;
  if (role === "admin" || role === "superadmin") return undefined;
  return `id=eq.${userId}`;
}
