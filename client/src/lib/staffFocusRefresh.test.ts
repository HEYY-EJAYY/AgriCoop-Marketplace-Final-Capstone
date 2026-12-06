import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { staffFocusRefreshPaths } from "./staffFocusRefresh";

describe("staffFocusRefreshPaths", () => {
  it("refreshes overviews for officers and system admins", () => {
    expect(staffFocusRefreshPaths("admin")).toContain("cooperativeAdmin.overview");
    expect(staffFocusRefreshPaths("admin")).toContain("admin.overview");
    expect(staffFocusRefreshPaths("superadmin")).toContain("admin.overview");
  });

  it("does nothing for buyers, sellers or signed-out users", () => {
    expect(staffFocusRefreshPaths("buyer")).toEqual([]);
    expect(staffFocusRefreshPaths("seller")).toEqual([]);
    expect(staffFocusRefreshPaths(undefined)).toEqual([]);
  });
});

describe("realtime subscription list", () => {
  const source = readFileSync(new URL("./useRealtimeInvalidation.tsx", import.meta.url), "utf8");

  it("no longer subscribes to the unpublished users table", () => {
    expect(source).not.toMatch(/^\s*users:/m);
  });

  it("refreshes the signed-in user's own account when a notification arrives", () => {
    expect(source).toMatch(/notifications: \[[^\]]*"auth\.me"/);
  });
});
