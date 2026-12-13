// After `vite build` + the SSR build of client/src/prerender/entry.tsx: write static HTML for the public,
// data-free pages so they paint before JavaScript loads (mobile LCP).
//   dist/public/app.html     the untouched SPA shell; every other route rewrites to it (vercel.json)
//   dist/public/index.html   "/" with the home page markup inside #root
//   dist/public/{about,privacy,terms}.html
// The SPA mounts with createRoot and replaces the markup, so nothing has to match exactly.
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { prerenderPage } from "./prerender-lib.mjs";

const publicDir = resolve("dist/public");
const shell = readFileSync(join(publicDir, "index.html"), "utf8");
if (!shell.includes('<div id="root"></div>')) throw new Error("dist/public/index.html has no empty #root (already prerendered?)");
copyFileSync(join(publicDir, "index.html"), join(publicDir, "app.html"));

const { render } = await import(pathToFileURL(resolve("dist/prerender/entry.js")).href);
const PAGES = [
  { path: "/", file: "index.html", title: null },
  { path: "/about", file: "about.html", title: "How AgriCoop works | AgriCoop" },
  { path: "/privacy", file: "privacy.html", title: "Privacy notice | AgriCoop" },
  { path: "/terms", file: "terms.html", title: "Terms of use | AgriCoop" },
];

for (const page of PAGES) {
  const html = prerenderPage(shell, render(page.path), page.title);
  writeFileSync(join(publicDir, page.file), html);
  console.log(`prerendered ${page.path} -> dist/public/${page.file} (${Math.round(html.length / 1024)} kB)`);
}
