import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRefreshQueue, REFRESH_COALESCE_MS, REFRESH_STUCK_MS } from "./refreshQueue";

describe("createRefreshQueue", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it("refreshes once for a burst of events", async () => {
    const refresh = vi.fn().mockResolvedValue(undefined);
    const queue = createRefreshQueue(refresh);
    for (let i = 0; i < 6; i += 1) queue.request("cooperativeAdmin.overview");
    await vi.advanceTimersByTimeAsync(REFRESH_COALESCE_MS);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("does not restart a running refresh, and refreshes once more after it", async () => {
    let finish: () => void = () => undefined;
    const refresh = vi.fn().mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; })).mockResolvedValue(undefined);
    const queue = createRefreshQueue(refresh);
    queue.request("a.b");
    await vi.advanceTimersByTimeAsync(REFRESH_COALESCE_MS);
    queue.request("a.b"); queue.request("a.b");
    await vi.advanceTimersByTimeAsync(2_000);
    expect(refresh).toHaveBeenCalledTimes(1);
    finish();
    await vi.advanceTimersByTimeAsync(REFRESH_COALESCE_MS);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("recovers from a failed or stuck refresh, and stops after dispose", async () => {
    const refresh = vi.fn().mockRejectedValueOnce(new Error("offline")).mockImplementation(() => new Promise(() => undefined));
    const queue = createRefreshQueue(refresh);
    queue.request("a.b"); await vi.advanceTimersByTimeAsync(REFRESH_COALESCE_MS);
    queue.request("a.b"); await vi.advanceTimersByTimeAsync(REFRESH_COALESCE_MS);
    expect(refresh).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(REFRESH_STUCK_MS);
    queue.request("a.b"); await vi.advanceTimersByTimeAsync(REFRESH_COALESCE_MS);
    expect(refresh).toHaveBeenCalledTimes(3);
    queue.dispose(); queue.request("c.d"); await vi.advanceTimersByTimeAsync(1_000);
    expect(refresh).toHaveBeenCalledTimes(3);
  });
});
