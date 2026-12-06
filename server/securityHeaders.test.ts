import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

type HeaderRule = { source: string; headers: Array<{ key: string; value: string }> };

describe("vercel.json security headers", () => {
  const config = JSON.parse(readFileSync("vercel.json", "utf8")) as { headers: HeaderRule[] };
  const global = config.headers.find(rule => rule.source === "/(.*)");
  const value = (key: string) => global?.headers.find(h => h.key.toLowerCase() === key.toLowerCase())?.value;

  it("applies baseline headers to every route", () => {
    expect(global).toBeDefined();
    expect(value("X-Content-Type-Options")).toBe("nosniff");
    expect(value("X-Frame-Options")).toBe("DENY");
    expect(value("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(value("Permissions-Policy")).toContain("camera=()");
  });

  it("keeps the immutable cache rule for hashed assets", () => {
    const assets = config.headers.find(rule => rule.source === "/assets/(.*)");
    expect(assets?.headers.find(h => h.key === "Cache-Control")?.value).toContain("immutable");
  });
});
