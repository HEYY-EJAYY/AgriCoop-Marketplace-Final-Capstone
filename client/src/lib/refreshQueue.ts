/** One write can fire several live events (order, events, transaction, notification…). */
export const REFRESH_COALESCE_MS = 150;
/** A refresh still running after this long no longer holds back the next one. */
export const REFRESH_STUCK_MS = 10_000;

/**
 * Refreshes each query once per burst of events, and never cancels a refresh that is already running:
 * events that arrive meanwhile cause exactly one more refresh afterwards. Restarting on every event kept
 * pushing back slow queries such as the officer overview.
 */
export function createRefreshQueue(refresh: (path: string) => Promise<unknown>) {
  type Entry = { timer: ReturnType<typeof setTimeout> | null; startedAt: number | null; again: boolean };
  const entries = new Map<string, Entry>();
  let disposed = false;

  const run = (path: string, entry: Entry) => {
    entry.timer = null;
    const startedAt = Date.now();
    entry.startedAt = startedAt;
    entry.again = false;
    void refresh(path).catch(() => undefined).then(() => {
      if (disposed || entry.startedAt !== startedAt) return;
      entry.startedAt = null;
      if (entry.again) request(path);
    });
  };

  const request = (path: string) => {
    if (disposed) return;
    const entry = entries.get(path) ?? { timer: null, startedAt: null, again: false };
    entries.set(path, entry);
    if (entry.timer !== null) return;
    if (entry.startedAt !== null && Date.now() - entry.startedAt < REFRESH_STUCK_MS) { entry.again = true; return; }
    entry.timer = setTimeout(() => run(path, entry), REFRESH_COALESCE_MS);
  };

  return {
    request,
    dispose() {
      disposed = true;
      entries.forEach(entry => { if (entry.timer !== null) clearTimeout(entry.timer); });
      entries.clear();
    },
  };
}
