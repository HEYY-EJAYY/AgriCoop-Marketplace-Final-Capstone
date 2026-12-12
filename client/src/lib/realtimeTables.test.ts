import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  POLLED_ONLY_QUERIES,
  REALTIME_FALLBACK_POLL_MS,
  REALTIME_TABLE_QUERIES,
  nextRealtimeStatus,
  shouldPollFallback,
} from "./realtimeTables";

/** Replays every migration's ADD/DROP TABLE on supabase_realtime to get the published set. */
function publishedTablesFromMigrations(): Set<string> {
  const dir = join(process.cwd(), "supabase", "migrations");
  const published = new Set<string>();
  for (const file of readdirSync(dir).filter(f => f.endsWith(".sql")).sort()) {
    const sql = readFileSync(join(dir, file), "utf8");
    if (!/supabase_realtime/.test(sql)) continue;
    const body = sql.replace(/^\s*--.*$/gm, "");
    for (const block of body.matchAll(/ARRAY\[([^\]]+)\][\s\S]*?(ADD|DROP) TABLE/gi)) {
      for (const name of block[1].matchAll(/'([A-Za-z]+)'/g)) {
        if (block[2].toUpperCase() === "ADD") published.add(name[1]); else published.delete(name[1]);
      }
    }
    for (const drop of body.matchAll(/DROP TABLE agricoop_app\.("?)([A-Za-z]+)\1/gi)) published.delete(drop[2]);
  }
  return published;
}

describe("realtime publication coverage", () => {
  it("publishes exactly the tables the client subscribes to (users excluded)", () => {
    const published = publishedTablesFromMigrations();
    expect(published.has("users")).toBe(false);
    expect([...published].sort()).toEqual(Object.keys(REALTIME_TABLE_QUERIES).sort());
  });

  it("never subscribes to the users table", () => {
    expect(Object.keys(REALTIME_TABLE_QUERIES)).not.toContain("users");
  });

  it("still refreshes the unpublished staff queues through polling", () => {
    expect(POLLED_ONLY_QUERIES).toContain("account.verificationQueue");
    expect(POLLED_ONLY_QUERIES).toContain("officerApplications.pendingList");
    expect(REALTIME_FALLBACK_POLL_MS).toBe(30_000);
  });

  it("refreshes the buyer's PayMongo return page when an order changes", () => {
    expect(REALTIME_TABLE_QUERIES.orders).toContain("payments.paymongoStatus");
  });
});

describe("realtime status", () => {
  it("is live once subscribed", () => {
    expect(nextRealtimeStatus("SUBSCRIBED", true, "connecting")).toBe("live");
  });

  it("shows reconnecting after a drop from live, connecting on a first failure", () => {
    expect(nextRealtimeStatus("CHANNEL_ERROR", true, "live")).toBe("reconnecting");
    expect(nextRealtimeStatus("TIMED_OUT", true, "live")).toBe("reconnecting");
    expect(nextRealtimeStatus("CLOSED", true, "idle")).toBe("connecting");
  });

  it("shows offline whenever the browser is offline", () => {
    expect(nextRealtimeStatus("SUBSCRIBED", false, "live")).toBe("offline");
  });

  it("polls only while not live and visible", () => {
    expect(shouldPollFallback("live", true)).toBe(false);
    expect(shouldPollFallback("idle", true)).toBe(false);
    expect(shouldPollFallback("reconnecting", true)).toBe(true);
    expect(shouldPollFallback("offline", true)).toBe(true);
    expect(shouldPollFallback("reconnecting", false)).toBe(false);
  });
});
