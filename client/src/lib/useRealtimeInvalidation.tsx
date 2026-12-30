import { useEffect, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { useAuth } from "@/_core/hooks/useAuth";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { trpc } from "@/lib/trpc";
import { createRefreshQueue } from "@/lib/refreshQueue";
import { staffFocusRefreshPaths } from "@/lib/staffFocusRefresh";
import {
  POLLED_ONLY_QUERIES,
  CONNECTION_LOST_TOAST_DELAY_MS,
  CONNECTION_LOST_TOAST_ID,
  CONNECTION_TOASTER_ID,
  REALTIME_FALLBACK_POLL_MS,
  REALTIME_TABLE_QUERIES,
  isConnectionLost,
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
 *  - No badge in the header. If the socket stays down for more than 30 s, a
 *    small non-blocking toast ("Connection lost — retrying…") appears at the
 *    bottom and disappears as soon as the connection is back.
 *  - The state is also mirrored on <html data-realtime-status> for tests.
 */

let currentStatus: RealtimeStatus = "idle";
const statusListeners = new Set<() => void>();

let lostTimer: ReturnType<typeof setTimeout> | null = null;

/** Shows the connection-lost toast only after 30 s without a live socket; clears it on reconnect. */
function updateConnectionToast(status: RealtimeStatus) {
  if (isConnectionLost(status)) {
    if (lostTimer === null) {
      lostTimer = setTimeout(() => {
        lostTimer = null;
        if (isConnectionLost(currentStatus)) {
          toast("Connection lost — retrying…", { id: CONNECTION_LOST_TOAST_ID, toasterId: CONNECTION_TOASTER_ID, duration: Infinity, dismissible: false });
        }
      }, CONNECTION_LOST_TOAST_DELAY_MS);
    }
    return;
  }
  if (lostTimer !== null) {
    clearTimeout(lostTimer);
    lostTimer = null;
  }
  toast.dismiss(CONNECTION_LOST_TOAST_ID);
}

function setRealtimeStatus(next: RealtimeStatus) {
  if (next === currentStatus) return;
  currentStatus = next;
  if (typeof document !== "undefined") document.documentElement.dataset.realtimeStatus = next;
  updateConnectionToast(next);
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
  return router?.[procName]?.invalidate() ?? Promise.resolve();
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

    const queue = createRefreshQueue(path => invalidatePath(utils, path));
    const allPaths = Array.from(new Set([...Object.values(REALTIME_TABLE_QUERIES).flat(), ...POLLED_ONLY_QUERIES]));
    const invalidateAll = () => {
      for (const p of allPaths) queue.request(p);
    };

    let lastChannelStatus = "CONNECTING";
    const isOnline = () => typeof navigator === "undefined" || navigator.onLine !== false;
    setRealtimeStatus(isOnline() ? "connecting" : "offline");

    const channel = supabase.channel(`agricoop-realtime-${userId}`);
    for (const table of Object.keys(REALTIME_TABLE_QUERIES)) {
      channel.on("postgres_changes", { event: "*", schema: "agricoop_app", table }, () => {
        for (const p of REALTIME_TABLE_QUERIES[table]) queue.request(p);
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
      if (document.visibilityState === "visible") for (const p of focusPaths) queue.request(p);
    };
    if (focusPaths.length) {
      window.addEventListener("focus", onFocus);
      document.addEventListener("visibilitychange", onFocus);
    }

    return () => {
      window.clearInterval(poll);
      queue.dispose();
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
