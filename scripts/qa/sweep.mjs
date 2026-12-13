// Production QA sweep, read-only (no clicks that change data).
//  1. Every route as every role (guest, buyer, seller, officer, superadmin) in Chromium at 1280 and 375 px:
//     axe WCAG 2.2 AA (serious/critical), console errors, failed network requests, horizontal overflow,
//     error boundary, keyboard: first Tab lands on a visible, focus-ringed element.
//  2. Cross-browser layout: one key page per role in Chromium, Firefox and WebKit at 360/375/768/1280/1920 px,
//     overflow check + screenshot to docs/qa/screens/ (emails/phones/addresses blurred first).
// Credentials: E2E_* from .env.e2e. Output: docs/qa/sweep-summary.json.
// Usage: node scripts/qa/sweep.mjs [--base https://...] [--skip-xbrowser]
import { chromium, firefox, webkit } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { config } from "dotenv";
import { mkdirSync, writeFileSync } from "node:fs";

config({ path: ".env.e2e", quiet: true });
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > -1 ? process.argv[i + 1] : d; };
const BASE = arg("--base", "https://agricoop-marketplace-final-capstone.vercel.app");
const OUT = "docs/qa"; mkdirSync(`${OUT}/screens`, { recursive: true });
const env = k => process.env[k]?.trim() ?? "";

const ROUTES = {
  guest: ["/", "/about", "/privacy", "/terms", "/marketplace", "/products/65", "/cooperatives/agricoopbutuanproducerscooperative", "/support", "/auth", "/this-page-does-not-exist"],
  buyer: ["/marketplace", "/checkout", "/activity", "/messages", "/support", "/profile", "/dashboard"],
  seller: ["/dashboard", "/messages", "/support", "/profile", "/marketplace"],
  officer: ["/dashboard", "/dashboard?section=orders", "/dashboard?section=products", "/dashboard?section=payments", "/support-tickets", "/reports", "/admin/payment-options", "/admin/audit-logs", "/profile"],
  superadmin: ["/dashboard", "/dashboard?section=users", "/dashboard?section=settings", "/admin/payment-options", "/admin/audit-logs", "/reports", "/support-tickets", "/profile"],
};
const KEY_PAGE = { guest: "/marketplace", buyer: "/activity", seller: "/dashboard", officer: "/dashboard", superadmin: "/dashboard" };
const ENV_ROLE = { buyer: "BUYER", seller: "SELLER", officer: "OFFICER", superadmin: "SUPERADMIN" };

async function signIn(page, role) {
  if (role === "guest") return;
  await page.goto(`${BASE}/auth`);
  await page.getByLabel("Email", { exact: true }).fill(env(`E2E_${ENV_ROLE[role]}_EMAIL`));
  await page.locator("#auth-password").fill(env(`E2E_${ENV_ROLE[role]}_PASSWORD`));
  await page.getByRole("button", { name: /^Sign in$/ }).click();
  try {
    await page.waitForURL(u => !u.pathname.startsWith("/auth"), { timeout: 90_000 });
  } catch (error) {
    await page.locator("#auth-password").fill("").catch(() => {});
    throw new Error(`${role} could not sign in`);
  }
  await page.waitForLoadState("networkidle").catch(() => {});
  const dlg = page.getByRole("alertdialog");
  if (await dlg.isVisible().catch(() => false)) {
    await page.getByRole("checkbox", { name: "I've read and agree to the Privacy Notice" }).check();
    await page.getByRole("button", { name: "Agree and continue" }).click();
    await dlg.waitFor({ state: "hidden" });
  }
}

function watch(page) {
  const problems = { console: [], failed: [] };
  page.on("console", m => { if (m.type() === "error") problems.console.push(m.text().slice(0, 200)); });
  page.on("pageerror", e => problems.console.push(`pageerror: ${String(e.message).slice(0, 200)}`));
  page.on("requestfailed", r => { const f = r.failure()?.errorText ?? ""; if (!/ERR_ABORTED|NS_BINDING_ABORTED|cancelled/i.test(f)) problems.failed.push(`${r.method()} ${r.url().slice(0, 120)} ${f}`); });
  page.on("response", r => { if (r.status() >= 400 && !r.url().includes("/this-page-does-not-exist")) problems.failed.push(`${r.status()} ${r.request().method()} ${r.url().slice(0, 120)}`); });
  return problems;
}

async function settle(page) {
  await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => {});
  await page.locator("h1").first().waitFor({ timeout: 15_000 }).catch(() => {});
  await page.waitForTimeout(800);
}

// The page scrolls sideways only if the root scroller is wider than the viewport. (body.scrollWidth also counts
// hidden absolutely positioned layers, e.g. an invisible chart tooltip, which do not cause scrolling.)
const overflow = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

// Header layout: visible controls must not overlap each other, stay inside the viewport, and text
// must not be clipped (except where an ellipsis is the intended design, e.g. the profile name).
const headerProblems = page => page.evaluate(() => {
  const header = document.querySelector("header");
  if (!header) return ["no header"];
  const W = document.documentElement.clientWidth;
  const items = Array.from(header.querySelectorAll("a, button, [role=status], input")).filter(el => {
    const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none";
  });
  const label = el => (el.getAttribute("aria-label") || el.textContent || el.tagName).trim().replace(/\s+/g, " ").slice(0, 30);
  const out = [];
  for (const el of items) {
    const r = el.getBoundingClientRect();
    if (r.left < -1 || r.right > W + 1) out.push(`outside viewport: ${label(el)}`);
  }
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const a = items[i], b = items[j];
    if (a.contains(b) || b.contains(a)) continue;
    const r1 = a.getBoundingClientRect(), r2 = b.getBoundingClientRect();
    const ox = Math.min(r1.right, r2.right) - Math.max(r1.left, r2.left), oy = Math.min(r1.bottom, r2.bottom) - Math.max(r1.top, r2.top);
    if (ox > 2 && oy > 2) out.push(`overlap: ${label(a)} / ${label(b)}`);
  }
  for (const el of header.querySelectorAll("*")) {
    const cs = getComputedStyle(el);
    const srOnly = el.clientWidth <= 1 || el.clientHeight <= 1 || cs.clip !== "auto" || cs.clipPath !== "none";
    if (!srOnly && el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== "visible" && cs.textOverflow !== "ellipsis" && el.clientWidth > 0 && el.children.length === 0) out.push(`clipped text: ${label(el)}`);
  }
  return out;
});

async function blur(page) {
  await page.evaluate(() => {
    const re = /@|(\+?63|0)9\d{2}[\s-]?\d{3}[\s-]?\d{4}|\b(street|st\.|brgy|barangay|purok|road)\b/i;
    for (const el of Array.from(document.querySelectorAll("body *"))) {
      const own = Array.from(el.childNodes).filter(c => c.nodeType === 3).map(c => c.textContent).join(" ");
      if (own.trim() && re.test(own)) el.style.filter = "blur(6px)";
    }
  }).catch(() => {});
}

const results = { base: BASE, startedAt: new Date().toISOString(), pages: [], xbrowser: [] };

// 1. Every route, every role, Chromium.
const browser = await chromium.launch();
const ONLY_ROLES = arg("--roles", "") ? arg("--roles", "").split(",") : null;
const XBROWSER_ONLY = process.argv.includes("--xbrowser-only");
for (const role of XBROWSER_ONLY ? [] : Object.keys(ROUTES).filter(r => !ONLY_ROLES || ONLY_ROLES.includes(r))) {
  for (const width of [1280, 375]) {
    const context = await browser.newContext({ viewport: { width, height: width < 500 ? 812 : 900 } });
    const page = await context.newPage();
    await signIn(page, role);
    for (const route of ROUTES[role]) {
      const problems = watch(page);
      await page.goto(`${BASE}${route}`);
      await settle(page);
      // preload: false stops axe from fetch()ing cross-origin stylesheets (blocked by our CSP connect-src, which would be reported as app errors).
      const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).options({ preload: false }).analyze();
      const serious = axe.violations.filter(v => v.impact === "serious" || v.impact === "critical").map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, sample: v.nodes[0]?.target.join(" ") }));
      const minor = axe.violations.filter(v => !(v.impact === "serious" || v.impact === "critical")).map(v => `${v.id}(${v.impact})`);
      await page.keyboard.press("Tab");
      const focus = await page.evaluate(() => {
        const el = document.activeElement; if (!el || el === document.body) return { ok: false, what: "body" };
        const s = getComputedStyle(el); const r = el.getBoundingClientRect();
        const ring = s.outlineStyle !== "none" && s.outlineWidth !== "0px" || s.boxShadow !== "none";
        return { ok: r.width > 0 && r.height > 0 && ring, what: `${el.tagName.toLowerCase()} ${(el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 30)}` };
      });
      const errorBoundary = await page.getByText(/This page couldn't load|Something went wrong/).count();
      const ov = await overflow(page);
      const entry = { role, route, width, axeSerious: serious, axeMinor: minor, console: problems.console, failed: problems.failed, overflowPx: ov, firstTabFocus: focus, errorBoundary: errorBoundary > 0 };
      results.pages.push(entry);
      const bad = serious.length || problems.console.length || problems.failed.length || ov > 1 || errorBoundary || !focus.ok;
      console.log(`${bad ? "ISSUE" : "ok   "} ${role.padEnd(10)} ${String(width).padEnd(4)} ${route}${bad ? " " + JSON.stringify({ s: serious.map(s => s.id), c: problems.console.length, f: problems.failed.slice(0, 2), ov, focus: focus.ok ? undefined : focus.what }) : ""}`);
      page.removeAllListeners("console"); page.removeAllListeners("pageerror"); page.removeAllListeners("requestfailed"); page.removeAllListeners("response");
    }
    await context.close();
  }
}
await browser.close();

// 2. Cross-browser layout.
if (!process.argv.includes("--skip-xbrowser")) {
  for (const [name, type] of [["chromium", chromium], ["firefox", firefox], ["webkit", webkit]]) {
    const b = await type.launch();
    for (const role of Object.keys(KEY_PAGE).filter(r => !ONLY_ROLES || ONLY_ROLES.includes(r))) {
      const context = await b.newContext({ viewport: { width: 1280, height: 900 } });
      const page = await context.newPage();
      await signIn(page, role);
      for (const width of [360, 375, 768, 1280, 1920]) {
        await page.setViewportSize({ width, height: width < 500 ? 812 : width < 1000 ? 1024 : 1080 });
        await page.goto(`${BASE}${KEY_PAGE[role]}`);
        await settle(page);
        // Charts size themselves after a resize observer tick; measure once more after they settle.
        await page.waitForTimeout(1500);
        const ov = await overflow(page);
        const header = await headerProblems(page);
        await blur(page);
        const shot = `${OUT}/screens/${name}-${role}-${width}.png`;
        await page.screenshot({ path: shot });
        // Header-only crop for quick review.
        await page.screenshot({ path: `${OUT}/screens/header-${name}-${role}-${width}.png`, clip: { x: 0, y: 0, width, height: Math.min(140, (await page.locator("header").first().boundingBox().catch(() => null))?.height ?? 90) } }).catch(() => {});
        results.xbrowser.push({ browser: name, role, page: KEY_PAGE[role], width, overflowPx: ov, header, screenshot: shot });
        const bad = ov > 1 || header.length;
        console.log(`${bad ? "ISSUE" : "ok   "} ${name.padEnd(8)} ${role.padEnd(10)} ${width}${ov > 1 ? ` overflow ${ov}px` : ""}${header.length ? " header: " + header.join("; ") : ""}`);
      }
      await context.close();
    }
    await b.close();
  }
}

const pages = results.pages;
results.summary = {
  pageChecks: pages.length,
  axeSeriousOrCritical: pages.reduce((n, p) => n + p.axeSerious.length, 0),
  consoleErrors: pages.reduce((n, p) => n + p.console.length, 0),
  failedRequests: pages.reduce((n, p) => n + p.failed.length, 0),
  overflowPages: pages.filter(p => p.overflowPx > 1).length,
  focusProblems: pages.filter(p => !p.firstTabFocus.ok).length,
  errorBoundaries: pages.filter(p => p.errorBoundary).length,
  xbrowserChecks: results.xbrowser.length,
  xbrowserOverflow: results.xbrowser.filter(x => x.overflowPx > 1).length,
  headerProblems: results.xbrowser.filter(x => x.header?.length).length,
};
writeFileSync(`${OUT}/sweep-summary.json`, JSON.stringify(results, null, 2));
console.log(JSON.stringify(results.summary));
