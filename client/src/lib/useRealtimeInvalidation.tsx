import { useEffect, useSyncExternalStore } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { trpc } from "@/lib/trpc";
import { staffFocusRefreshPaths } from "@/lib/staffFocusRefresh";
import {
  POLLED_ONLY_QUERIES,
  REALTIME_FALLBACK_POLL_MS,
  REALTIME_TABLE_QUERIES,
  nextRealtimeStatus,
  shouldPollFallback,
  type RealtimeStatus,
} from "@/lib/realtimeTables";

/**
 * Subscribes to Supabase Realtime postgres_changes for operational tables and
 * invalidates the matching tRPC queries so dashboards update without refresh.
 * RLS on the published tables scopes events to rows the user may SELECT.
 *
 * Resilience:
 *  - supabase-js rejoins the channel after a socket drop; every SUBSCRIBED
 *    (first join or rejoin) reconciles by invalidating everything, so events
 *    missed while disconnected are recovered.
 *  - While the channel is not live (connecting, reconnecting, offline) a
 *    polling fallback invalidates every query each 30 s.
 *  - The current state is exposed to the "Live" indicator in the app shell.
 */

let currentStatus: RealtimeStatus = "idle";
const statusListeners = new Set<() => void>();

function setRealtimeStatus(next: RealtimeStatus) {
  if (next === currentStatus) return;
  currentStatus = next;
  statusListeners.forEach(listener => listener());
}

export function getRealtimeStatus() {
  return currentStatus;
}

export function useRealtimeStatus(): RealtimeStatus {
  return useSyncExternalStore(
    listener => {
      statusListeners.add(listener);
      return () => statusListeners.delete(listener);
    },
    () => currentStatus,
    () => "idle" as RealtimeStatus,
  );
}

function invalidatePath(utils: ReturnType<typeof trpc.useUtils>, path: string) {
  const [routerName, procName] = path.split(".");
  const router = (utils as unknown as Record<string, Record<string, { invalidate: () => Promise<unknown> }>>)[routerName];
  router?.[procName]?.invalidate().catch(() => undefined);
}

export function RealtimeInvalidator() {
  const { user, isAuthenticated } = useAuth();
  const utils = trpc.useUtils();
  const userId = user?.id;
  const role = user?.role;

  useEffect(() => {
    if (!isAuthenticated || !userId || !isSupabaseConfigured) {
      setRealtimeStatus("idle");
      return;
    }

    const allPaths = Array.from(new Set([...Object.values(REALTIME_TABLE_QUERIES).flat(), ...POLLED_ONLY_QUERIES]));
    const invalidateAll = () => {
      for (const p of allPaths) invalidatePath(utils, p);
    };

    let lastChannelStatus = "CONNECTING";
    const isOnline = () => typeof navigator === "undefined" || navigator.onLine !== false;
    setRealtimeStatus(isOnline() ? "connecting" : "offline");

    const channel = supabase.channel(`agricoop-realtime-${userId}`);
    for (const table of Object.keys(REALTIME_TABLE_QUERIES)) {
      channel.on("postgres_changes", { event: "*", schema: "agricoop_app", table }, () => {
        for (const p of REALTIME_TABLE_QUERIES[table]) invalidatePath(utils, p);
      });
    }
    channel.subscribe(status => {
      lastChannelStatus = status;
      setRealtimeStatus(nextRealtimeStatus(status, isOnline(), currentStatus));
      // Reconcile on (re)subscribe so missed events during disconnects are recovered.
      if (status === "SUBSCRIBED") invalidateAll();
    });

    const onConnectivity = () => setRealtimeStatus(nextRealtimeStatus(lastChannelStatus, isOnline(), currentStatus === "offline" ? "reconnecting" : currentStatus));
    window.addEventListener("online", onConnectivity);
    window.addEventListener("offline", onConnectivity);

    // Polling fallback: only while the socket is not delivering events.
    const poll = window.setInterval(() => {
      if (shouldPollFallback(currentStatus, document.visibilityState === "visible")) invalidateAll();
    }, REALTIME_FALLBACK_POLL_MS);

    const focusPaths = staffFocusRefreshPaths(role);
    const onFocus = () => {
      if (document.visibilityState === "visible") for (const p of focusPaths) invalidatePath(utils, p);
    };
    if (focusPaths.length) {
      window.addEventListener("focus", onFocus);
      document.addEventListener("visibilitychange", onFocus);
    }

    return () => {
      window.clearInterval(poll);
      window.removeEventListener("online", onConnectivity);
      window.removeEventListener("offline", onConnectivity);
      supabase.removeChannel(channel);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
      setRealtimeStatus("idle");
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, userId, role]);

  return null;
}

const STATUS_LABEL: Record<Exclude<RealtimeStatus, "idle">, string> = {
  live: "Live",
  connecting: "Connecting…",
  reconnecting: "Reconnecting…",
  offline: "Offline",
};

/**
 * Small live-updates indicator for the app shell. Fixed width (the dot is
 * always there; the label only shows from sm up inside a fixed box), so
 * switching states never shifts the header layout.
 */
export function RealtimeStatusIndicator() {
  const status = useRealtimeStatus();
  if (status === "idle") return null;
  const label = STATUS_LABEL[status];
  const dot = status === "live" ? "bg-[#3f8a50]" : status === "offline" ? "bg-[#a34838]" : "animate-pulse bg-[#c48a1c]";
  return (
    <span
      className="inline-flex h-8 w-4 shrink-0 items-center justify-center gap-1.5 text-xs font-semibold text-[#4c5f52] xl:w-[7.25rem] xl:justify-start"
      role="status"
      aria-live="polite"
      title={status === "live" ? "Live updates are on" : `Live updates: ${label}`}
      data-testid="realtime-status"
      data-status={status}
    >
      <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} aria-hidden />
      <span className="sr-only xl:not-sr-only">{label}</span>
    </span>
  );
}
