import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { CONTENT_SECURITY_POLICY, FONT_ONLOAD_HASH } from "./securityHeaders";

const vercel = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
const headers: Array<{ key: string; value: string }> = vercel.headers[0].headers;
const header = (key: string) => headers.find(h => h.key === key)?.value;

describe("security headers", () => {
  it("vercel.json carries the CSP from shared/securityHeaders.ts", () => {
    const csp = header("Content-Security-Policy") ?? header("Content-Security-Policy-Report-Only");
    expect(csp).toBe(CONTENT_SECURITY_POLICY);
  });
  it("the hash allows exactly the font stylesheet onload handler used in index.html", () => {
    const html = readFileSync(new URL("../client/index.html", import.meta.url), "utf8");
    expect(html).toContain(`onload="this.media='all'"`);
    const hash = createHash("sha256").update("this.media='all'").digest("base64");
    expect(FONT_ONLOAD_HASH).toBe(`'sha256-${hash}'`);
  });
  it("blocks inline scripts, framing, plugins and foreign form posts", () => {
    expect(CONTENT_SECURITY_POLICY).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(CONTENT_SECURITY_POLICY).not.toMatch(/'unsafe-eval'/);
    for (const d of ["frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'", "form-action 'self'"]) expect(CONTENT_SECURITY_POLICY).toContain(d);
  });
  it("keeps the other hardening headers", () => {
    expect(header("X-Content-Type-Options")).toBe("nosniff");
    expect(header("X-Frame-Options")).toBe("DENY");
    expect(header("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(header("Strict-Transport-Security")).toMatch(/max-age=31536000/);
    expect(header("Cross-Origin-Opener-Policy")).toBe("same-origin");
  });
});
