/**
 * agricoop_app.users is not in the supabase_realtime publication
 * (migration 20261205002059), so staff dashboards no longer get a live event
 * when someone registers or edits their profile. The global query default is
 * refetchOnWindowFocus: false, so staff overviews are refreshed explicitly
 * when the window regains focus. Buyers and sellers get nothing extra.
 */
export function staffFocusRefreshPaths(role: string | null | undefined): string[] {
  if (role === "superadmin") return ["admin.overview", "officerApplications.pendingList", "notifications.pendingCounts"];
  if (role === "admin") return ["admin.overview", "cooperativeAdmin.overview", "notifications.pendingCounts"];
  return [];
}
