import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM build script
import { prerenderPage } from "./prerender-lib.mjs";

const vercel = JSON.parse(readFileSync("vercel.json", "utf8"));

describe("prerendered public pages", () => {
  it("puts the markup in #root, hoists resource hints into <head> and sets the title", () => {
    const shell = '<html><head><title>AgriCoop</title></head><body><div id="root"></div></body></html>';
    const html = prerenderPage(shell, '<link rel="preload" as="image" href="/a.webp"/><main><h1>Hi</h1></main>', "About | AgriCoop");
    expect(html).toContain('<div id="root"><main><h1>Hi</h1></main></div>');
    expect(html).toMatch(/<link rel="preload" as="image" href="\/a.webp"\/>\s*<\/head>/);
    expect(html).toContain("<title>About | AgriCoop</title>");
  });

  it("routes every other path to the empty shell, not the prerendered home", () => {
    const rewrites: Array<{ source: string; destination: string }> = vercel.rewrites;
    const catchAll = rewrites.findIndex(r => r.source === "/(.*)");
    expect(rewrites[catchAll].destination).toBe("/app.html");
    for (const page of ["about", "privacy", "terms"]) {
      const i = rewrites.findIndex(r => r.source === `/${page}`);
      expect(i).toBeGreaterThanOrEqual(0);
      expect(i).toBeLessThan(catchAll);
      expect(rewrites[i].destination).toBe(`/${page}.html`);
    }
    expect(vercel.functions["api/index.ts"].includeFiles).toContain("app");
  });

  it("server-rendered product pages start from the empty shell", async () => {
    const { templateCandidates } = await import("../server/_core/productPage");
    expect(templateCandidates()[0]).toMatch(/app\.html$/);
  });
});
