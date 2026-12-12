import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Guards for issues the production axe sweep (scripts/qa/sweep.mjs) found on 2026-12-12. */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\./.test(name) ? [path] : [];
  });
}

describe("accessibility guards", () => {
  it("uses no text colours that fail WCAG AA contrast on the app's light backgrounds", () => {
    // #738174 (3.7–4.1:1) and #638947 (3.7–4.0:1) were flagged by axe; #5a6d5f and #4a6d34 pass (5+:1).
    const offenders = sources("client/src").filter(file => /text-\[#(738174|638947)\]/i.test(readFileSync(file, "utf8")));
    expect(offenders).toEqual([]);
  });

  it("makes the horizontally scrolling audit-log table keyboard-reachable", () => {
    const page = readFileSync("client/src/pages/AuditLogs.tsx", "utf8");
    expect(page).toMatch(/overflow-x-auto[^>]*tabIndex=\{0\}[^>]*role="region"[^>]*aria-label=/);
  });

  it("keeps chart tooltips inside the viewport on phones", () => {
    const charts = readFileSync("client/src/components/analytics/DashboardAnalytics.tsx", "utf8");
    const tooltips = charts.match(/<Tooltip\b[^>]*>/g) ?? [];
    expect(tooltips.length).toBeGreaterThan(0);
    for (const tooltip of tooltips) expect(tooltip).toContain("allowEscapeViewBox={{ x: false, y: false }}");
  });
  it("lets the header profile button shrink on tablets instead of pushing past the edge", () => {
    const shell = readFileSync("client/src/components/AgriShell.tsx", "utf8");
    expect(shell).toMatch(/inline-flex min-w-0 shrink max-w-\[min\(100%,14rem\)\][^"]*lg:max-w-xs/);
    expect(shell).not.toMatch(/14rem\)\][^"]* sm:max-w-xs/);
  });
});
