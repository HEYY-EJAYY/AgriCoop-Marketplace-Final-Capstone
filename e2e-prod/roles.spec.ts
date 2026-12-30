import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

/**
 * Every-role acceptance run (production or local QA stack).
 * Credentials come only from E2E_{BUYER,SELLER,OFFICER,SUPERADMIN}_{EMAIL,PASSWORD}; they are never logged
 * (traces are off; only explicit, blurred screenshots are saved to e2e-results/).
 * Test data is labelled "E2E TEST <stamp>" and cleaned up at the end (orders cancelled, quotation archived,
 * buyer cart restored). Created ids are written to e2e-results/created-ids.json.
 */
type Role = "buyer" | "seller" | "officer" | "superadmin";
const ROLES: Role[] = ["buyer", "seller", "officer", "superadmin"];
const env = (k: string) => process.env[k]?.trim() ?? "";
const creds = Object.fromEntries(ROLES.map(r => [r, { email: env(`E2E_${r.toUpperCase()}_EMAIL`), password: env(`E2E_${r.toUpperCase()}_PASSWORD`) }])) as Record<Role, { email: string; password: string }>;
const missing = ROLES.flatMap(r => [!creds[r].email && `E2E_${r.toUpperCase()}_EMAIL`, !creds[r].password && `E2E_${r.toUpperCase()}_PASSWORD`].filter(Boolean));
const STAMP = new Date().toISOString().replace(/[:.]/g, "").slice(0, 15) + "Z";
const LABEL = `E2E TEST ${STAMP}`;
const OUT = "e2e-results";
mkdirSync(OUT, { recursive: true });

const results: Array<{ role: Role | "all"; check: string; ok: boolean; detail?: string }> = [];
const csp: Array<{ role: Role; page: string; directive: string; blocked: string }> = [];
const created: Record<string, unknown> = { label: LABEL };
// Test data left by an earlier run that stopped before its cleanup step (cleaned up again in test 7).
const leftovers: Array<Record<string, unknown>> = (() => {
  try {
    if (!existsSync(`${OUT}/created-ids.json`)) return [];
    const prev = JSON.parse(readFileSync(`${OUT}/created-ids.json`, "utf8"));
    const chain: Array<Record<string, unknown>> = [];
    if (prev && !prev.cleanedUp && prev.label !== LABEL) chain.push(prev);
    for (const older of (prev?.uncleaned ?? []) as Array<Record<string, unknown>>) chain.push(older);
    return chain.map(({ uncleaned: _u, ...rest }) => rest);
  } catch { return []; }
})();
// Until this run's cleanup succeeds, keep the older leftovers in its record too.
if (leftovers.length) created.uncleaned = leftovers;
const record = (role: Role | "all", check: string, ok: boolean, detail = "") => { results.push({ role, check, ok, detail }); };

const ctx: Partial<Record<Role, { context: BrowserContext; page: Page }>> = {};

async function blurAndShot(page: Page, name: string) {
  await page.evaluate(() => {
    const re = /@|(\+?63|0)9\d{2}[\s-]?\d{3}[\s-]?\d{4}|\b\d{4}[\s-]?\d{3}[\s-]?\d{4}\b|\b(street|st\.|brgy|barangay|purok|road|city)\b/i;
    for (const el of Array.from(document.querySelectorAll("body *"))) {
      const own = Array.from(el.childNodes).filter(c => c.nodeType === 3).map(c => c.textContent).join(" ");
      if (own.trim() && re.test(own)) (el as HTMLElement).style.filter = "blur(6px)";
    }
  }).catch(() => {});
  await page.screenshot({ path: `${OUT}/${name}.png` });
}

async function trpc(page: Page, path: string, input?: unknown, kind: "query" | "mutation" = "query") {
  return page.evaluate(async ({ path, input, kind }) => {
    const key = Object.keys(localStorage).find(k => /auth-token$/.test(k));
    const token = key ? JSON.parse(localStorage.getItem(key) || "{}").access_token : null;
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (token) headers.authorization = `Bearer ${token}`;
    const enc = input === undefined ? {} : { json: input };
    const r = kind === "query"
      ? await fetch(`/api/trpc/${path}?input=${encodeURIComponent(JSON.stringify(enc))}`, { headers })
      : await fetch(`/api/trpc/${path}`, { method: "POST", headers, body: JSON.stringify(enc) });
    const body = await r.json().catch(() => ({}));
    return body.error ? { ok: false as const, status: r.status, code: body.error.json?.data?.code, message: body.error.json?.message as string } : { ok: true as const, status: r.status, data: body.result?.data?.json };
  }, { path, input, kind });
}

async function settle(page: Page, ms = 800) { await page.waitForLoadState("networkidle").catch(() => {}); await page.waitForTimeout(ms); }
async function noErrorBoundary(page: Page) { return !(await page.getByText(/This page couldn't load|Something went wrong loading this page/).count()); }

async function openRole(browser: Browser, role: Role) {
  const context = await browser.newContext();
  await context.exposeBinding("__e2eCsp", (_src, v: { directive: string; blocked: string; page: string }) => { csp.push({ role, ...v }); });
  await context.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", e => {
      (window as unknown as { __e2eCsp: (v: unknown) => void }).__e2eCsp({ directive: e.effectiveDirective, blocked: e.blockedURI, page: location.pathname });
    });
  });
  const page = await context.newPage();
  await page.goto("/auth");
  await page.getByLabel("Email", { exact: true }).fill(creds[role].email);
  await page.locator("#auth-password").fill(creds[role].password);
  await page.getByRole("button", { name: /^Sign in$/ }).click();
  // On a failed sign-in, wipe the typed password first: Playwright's error-context page snapshot records field values.
  await page.waitForURL(u => !u.pathname.startsWith("/auth"), { timeout: 90_000 }).catch(async error => { await page.locator("#auth-password").fill("").catch(() => {}); throw error; });
  await settle(page, 1500);
  ctx[role] = { context, page };
  return page;
}

async function consent(page: Page, role: Role) {
  const dlg = page.getByRole("alertdialog");
  await dlg.waitFor({ timeout: 8000 }).catch(() => {});
  if (!(await dlg.isVisible().catch(() => false))) {
    const s = await trpc(page, "auth.privacyConsent");
    record(role, "consent already stored (no prompt shown)", Boolean(s.ok && s.data?.consentedAt), s.ok ? "" : s.message);
    return;
  }
  await blurAndShot(page, `${role}-consent-prompt`);
  const agree = page.getByRole("button", { name: "Agree and continue" });
  record(role, "consent: Agree is disabled until the box is ticked", await agree.isDisabled());
  await page.getByRole("checkbox", { name: "I've read and agree to the Privacy Notice" }).check();
  await agree.click();
  await dlg.waitFor({ state: "hidden", timeout: 20_000 });
  await page.reload(); await settle(page, 1500);
  record(role, "consent: accepted, prompt gone after reload", !(await page.getByRole("alertdialog").isVisible().catch(() => false)));
}

async function visit(page: Page, role: Role, path: string, shot?: string) {
  await page.goto(path); await settle(page, 1200);
  // Large dashboards can still show their loading spinner here; wait for the heading, not a fixed time.
  await page.locator("h1").first().waitFor({ timeout: 20_000 }).catch(() => {});
  const ok = await noErrorBoundary(page) && (await page.locator("h1").count()) >= 1;
  record(role, `page loads: ${path}`, ok);
  if (shot) await blurAndShot(page, shot);
  return ok;
}

test.describe.configure({ mode: "serial" });
test.skip(missing.length > 0, `Missing: ${missing.join(", ")}`);

// Cleanup runs here, not as a test: in serial mode a failed test skips the remaining tests, and
// skipped cleanup leaves orders that hold stock and break the next run.
let cleanupDone = false;
async function cleanUpEverything() {
  if (cleanupDone) return;
  cleanupDone = true;
  if (!ctx.officer || !ctx.buyer) {
    record("all", "cleanup: officer and buyer must be signed in", !(created.cartOrderId || created.quotedOrderId || created.quotationId || leftovers.length));
    return;
  }
  try {
    await cleanUp(created, LABEL);
    // Older interrupted runs, newest first; the oldest saved the buyer's original cart, so it is restored last.
    for (const old of leftovers) await cleanUp(old, String(old.label ?? LABEL));
    if (leftovers.length) created.cleanedLeftovers = leftovers.map(l => l.label);
  } catch (error) {
    record("all", "cleanup: finished without an error", false, String((error as Error)?.message ?? error).slice(0, 200));
  }
  created.cleanedUp = results.filter(r => !r.ok && r.check.startsWith("cleanup")).length === 0;
  if (created.cleanedUp) delete created.uncleaned;
}

test.afterAll(async () => {
  await cleanUpEverything();
  writeFileSync(`${OUT}/summary.json`, JSON.stringify({ label: LABEL, passed: results.filter(r => r.ok).length, failed: results.filter(r => !r.ok).length, results, csp, created }, null, 2));
  writeFileSync(`${OUT}/created-ids.json`, JSON.stringify(created, null, 2));
  for (const r of ROLES) await ctx[r]?.context.close().catch(() => {});
});

test("1. every role signs in and the consent prompt works", async ({ browser }) => {
  for (const role of ROLES) {
    const page = await openRole(browser, role);
    await consent(page, role);
  }
  expect(results.filter(r => !r.ok)).toEqual([]);
});

test("2. A1 checks: password rule, plain errors", async () => {
  const page = ctx.buyer!.page;
  const weak = await trpc(page, "auth.register", { email: `e2e-${STAMP.toLowerCase()}@example.invalid`, password: "password", name: LABEL, role: "buyer", privacyConsent: true }, "mutation");
  record("all", "password rule: 'password' is rejected with the plain rule", !weak.ok && weak.message === "Include at least one letter and one number in your password.", weak.ok ? "accepted!" : weak.message);
  const bad = await trpc(page, "marketplace.byId", { id: "abc" });
  record("all", "plain error for invalid input (no codes, no stack)", !bad.ok && !/expected|received|\[|\{|\bat\s/.test(bad.message ?? "") && (bad.message ?? "").length < 140, bad.ok ? "" : bad.message);
  await page.goto("/profile"); await settle(page);
  const pw = page.locator("#profile-new-password");
  record("buyer", "profile password field requires 8+ characters", (await pw.getAttribute("minlength")) === "8");
  expect(results.filter(r => !r.ok)).toEqual([]);
});

test("3. buyer: marketplace → product → cart → checkout (Cash on Pickup) → My Orders", async () => {
  const buyer = ctx.buyer!.page, seller = ctx.seller!.page;
  const mine = await trpc(seller, "products.mine");
  const listing = (mine.data ?? []).map((r: any) => r.product ?? r).find((p: any) => p.status === "published" && p.verificationStatus === "approved" && p.visibility === "visible" && !p.deletedAt && p.stockQty >= (p.minOrderQty ?? 1) * 3 && p.allowsPickup !== false);
  expect(listing, "seller has a published, approved, in-stock pickup listing").toBeTruthy();
  created.productId = listing.id;
  // Keep the buyer's own cart: remove it now, restore it at the end.
  const cart = await trpc(buyer, "cart.mine");
  created.savedCart = (cart.data ?? []).map((i: any) => ({ productId: i.productId ?? i.product?.id, quantity: i.quantity }));
  for (const item of created.savedCart as any[]) await trpc(buyer, "cart.remove", { productId: item.productId }, "mutation");

  await visit(buyer, "buyer", "/marketplace", "buyer-marketplace");
  await buyer.goto(`/products/${listing.id}`); await settle(buyer, 1500);
  record("buyer", "product page opens", (await buyer.getByText(listing.name).count()) > 0);
  const add = await trpc(buyer, "cart.add", { productId: listing.id }, "mutation");
  if (add.ok) await trpc(buyer, "cart.setQuantity", { productId: listing.id, quantity: listing.minOrderQty ?? 1 }, "mutation");
  record("buyer", "add to cart", add.ok, add.ok ? "" : add.message);
  await buyer.goto("/checkout"); await settle(buyer, 2000);
  await blurAndShot(buyer, "buyer-checkout");
  const pickup = buyer.getByRole("radio", { name: /^Pickup/ }).first();
  if (await pickup.count()) await pickup.check();
  const cash = buyer.getByRole("radio", { name: /Cash on Pickup/ }).first();
  if (await cash.count()) await cash.check();
  const before = await trpc(buyer, "orders.buyerMine");
  const beforeIds = new Set((before.data ?? []).map((r: any) => (r.order ?? r).id));
  await buyer.getByRole("button", { name: /^Place (order|\d+ orders)$/ }).click();
  await buyer.waitForTimeout(4000); await settle(buyer, 1500);
  const after = await trpc(buyer, "orders.buyerMine");
  const newOrders = (after.data ?? []).map((r: any) => r.order ?? r).filter((o: any) => !beforeIds.has(o.id));
  record("buyer", "checkout created exactly one order", newOrders.length === 1, `new: ${newOrders.map((o: any) => o.id).join(",")}`);
  created.cartOrderId = newOrders[0]?.id;
  await visit(buyer, "buyer", "/activity", "buyer-my-orders");
  record("buyer", "My Orders lists the new order", (await buyer.locator("body").innerText()).includes(`#${created.cartOrderId}`));
  expect(created.cartOrderId).toBeTruthy();
});

test("4. order lifecycle: officer approves → seller marks ready → officer records cash; audit log", async () => {
  const officer = ctx.officer!.page, seller = ctx.seller!.page;
  const id = created.cartOrderId as number;
  const officerCard = async () => { await officer.goto("/dashboard?section=orders"); await settle(officer, 1500); return officer.locator("div").filter({ hasText: new RegExp(`Order #${id}\\b`) }).filter({ has: officer.getByRole("button") }).last(); };
  let card = await officerCard();
  await card.getByRole("button", { name: "Approve order" }).click(); await settle(officer, 1500);
  record("officer", "approves the order", true);
  await seller.goto("/dashboard?tab=orders"); await settle(seller, 1500);
  await seller.getByTestId("tab-preparing").click(); await settle(seller, 500);
  record("seller", "sees the new order", (await seller.locator("body").innerText()).includes(`Order #${id}`));
  const sellerOrder = seller.getByTestId(`queue-order-${id}`);
  await sellerOrder.getByRole("button", { name: "Mark ready" }).click(); await settle(seller, 1500);
  await blurAndShot(seller, "seller-order-ready");
  card = await officerCard();
  await card.getByRole("button", { name: "Record cash received" }).click(); await settle(officer, 800);
  const confirm = officer.getByRole("alertdialog").getByRole("button").filter({ hasNotText: /Keep|Cancel|Back/ }).last();
  if (await confirm.count()) { await confirm.click(); await settle(officer, 1500); }
  const status = await trpc(ctx.buyer!.page, "orders.buyerMine");
  const order = (status.data ?? []).map((r: any) => r.order ?? r).find((o: any) => o.id === id);
  record("seller", "status updated to ready", order?.status === "ready", order?.status);
  record("officer", "cash received recorded (payment paid)", order?.paymentStatus === "paid", order?.paymentStatus);
  await officer.goto("/admin/audit-logs"); await settle(officer, 2000);
  const audit = await officer.locator("body").innerText();
  record("officer", "audit log lists the order's actions", audit.includes(`order #${id}`) && /Order Payment Recorded/.test(audit));
  await blurAndShot(officer, "officer-audit-log");
  await officer.goto("/dashboard?section=products"); await settle(officer, 2000);
  const sel = officer.locator("[data-testid=admin-listing-card] select[id^=listing-category-]").first();
  const opts = await sel.locator("option").allInnerTexts();
  record("officer", "Category is a dropdown with 'Add new category…'", (await sel.evaluate(e => e.tagName)) === "SELECT" && opts.includes("Add new category…"), `${opts.length} options`);
  expect(results.filter(r => !r.ok)).toEqual([]);
});

test("4b. decline and cancel show the same status to buyer, seller and officer", async () => {
  const buyer = ctx.buyer!.page, seller = ctx.seller!.page, officer = ctx.officer!.page;
  const productId = created.productId as number;
  const qty = ((await trpc(buyer, "marketplace.byId", { id: productId })).data?.product?.minOrderQty as number | undefined) ?? 1;
  for (const [who, page, path] of [["seller declines", seller, "orders.decline"], ["buyer cancels", buyer, "orders.cancelMine"]] as const) {
    const placed = await trpc(buyer, "orders.create", { items: [{ productId, quantity: qty }], paymentMethod: "cash_pickup", fulfillmentMethod: "pickup", buyerNote: LABEL, clientRequestId: crypto.randomUUID() }, "mutation");
    record("buyer", `${who}: order placed`, placed.ok, placed.ok ? "" : placed.message);
    if (!placed.ok) continue;
    const orderId = placed.data.orderId as number;
    ((created.extraOrderIds ??= []) as number[]).push(orderId);
    const hide = await trpc(seller, "orders.updateArchive", { orderIds: [orderId], action: "archive", side: "seller" }, "mutation");
    record("seller", `${who}: an active order cannot be hidden`, !hide.ok);
    const done = await trpc(page, path, { orderId, reason: LABEL }, "mutation");
    record("all", `${who}: accepted`, done.ok, done.ok ? "" : done.message);
    const seen = await Promise.all([buyer, seller, officer].map(async p => (await trpc(p, "orders.byId", { id: orderId })).data?.order?.status));
    record("all", `${who}: all three see Cancelled`, seen.every(status => status === "cancelled"), seen.join(" / "));
  }
  expect(results.filter(r => !r.ok)).toEqual([]);
});

test("5. quotation → accept → double-click place order → 'Ordered (#N)'", async () => {
  const buyer = ctx.buyer!.page, seller = ctx.seller!.page;
  const productId = created.productId as number;
  const p = await trpc(buyer, "marketplace.byId", { id: productId });
  const product = p.data?.product ?? p.data;
  expect(product, `product #${productId} is on the marketplace (open test orders may be holding its stock)`).toBeTruthy();
  const req = await trpc(buyer, "quotations.request", { productId, requestedQty: product.minOrderQty ?? 1, buyerNote: LABEL }, "mutation");
  record("buyer", "requests a quotation", req.ok, req.ok ? "" : req.message);
  const sq = await trpc(seller, "quotations.sellerMine");
  const quote = (sq.data ?? []).find((r: any) => r.quotation.buyerNote === LABEL)?.quotation;
  created.quotationId = quote?.id;
  const resp = await trpc(seller, "quotations.respond", { quotationId: quote.id, quotedPriceCents: product.priceCents, sellerNote: LABEL, status: "responded" }, "mutation");
  record("seller", "responds with a price", resp.ok, resp.ok ? "" : resp.message);
  // Only ever touch this run's own quotation: the account may have others.
  const card = buyer.getByTestId(`buyer-quotation-${quote.id}`);
  const showAccepted = () => buyer.locator("#quotations").getByRole("tab", { name: /^Accepted/ }).click();
  await buyer.goto("/activity"); await settle(buyer, 2000);
  await buyer.locator("#quotations").getByRole("tab", { name: /^Responded/ }).click();
  await card.getByRole("button", { name: "Accept quote" }).click(); await settle(buyer, 1500);
  await showAccepted();
  const place = card.getByRole("button", { name: "Place order at quoted price" });
  await place.scrollIntoViewIfNeeded();
  await place.dblclick(); await buyer.waitForTimeout(4000); await settle(buyer, 1500);
  const mine = await trpc(buyer, "quotations.buyerMine");
  const row = (mine.data ?? []).find((r: any) => r.quotation.id === quote.id);
  created.quotedOrderId = row?.orderedOrderId;
  const orders = await trpc(buyer, "orders.buyerMine");
  const fromQuote = (orders.data ?? []).map((r: any) => r.order ?? r).filter((o: any) => o.id === row?.orderedOrderId);
  record("buyer", "double-click created exactly one order from the quotation", Boolean(row?.orderedOrderId) && fromQuote.length === 1, `order ${row?.orderedOrderId}`);
  await buyer.goto("/activity"); await settle(buyer, 2000);
  await showAccepted(); await settle(buyer, 500);
  const link = card.getByRole("link", { name: `Ordered (#${row?.orderedOrderId})` });
  record("buyer", "My Orders shows 'Ordered (#N)' and hides the place-order button", (await link.count()) === 1 && (await card.getByRole("button", { name: "Place order at quoted price" }).count()) === 0);
  if (await link.count()) { await link.scrollIntoViewIfNeeded(); await blurAndShot(buyer, "buyer-quotation-ordered"); }
  expect(results.filter(r => !r.ok)).toEqual([]);
});

test("6. superadmin pages load", async () => {
  const page = ctx.superadmin!.page;
  for (const [path, shot] of [["/dashboard", "superadmin-dashboard"], ["/dashboard?section=users", ""], ["/dashboard?section=settings", "superadmin-payment-settings"], ["/admin/audit-logs", ""], ["/reports", "superadmin-reports"]] as const) {
    await visit(page, "superadmin", path, shot || undefined);
  }
  expect(results.filter(r => !r.ok)).toEqual([]);
});

test("6b. the header menu stays in the same place on every buyer and seller page", async () => {
  const pages = {
    buyer: ["/marketplace", "/activity", "/messages", "/support", "/profile"],
    seller: ["/marketplace", "/dashboard", "/dashboard?tab=orders", "/dashboard?tab=quotations", "/messages", "/support", "/profile"],
  };
  for (const role of ["buyer", "seller"] as const) {
    const page = ctx[role]!.page;
    const original = page.viewportSize();
    for (const width of [1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      const positions = new Set<string>();
      for (const path of pages[role]) {
        await page.goto(path); await settle(page, 1200);
        const box = await page.getByTestId("nav-link-Marketplace").boundingBox();
        positions.add(`${Math.round(box?.x ?? -1)},${Math.round(box?.y ?? -1)}`);
      }
      record(role, `menu position is identical on ${pages[role].length} pages at ${width}px`, positions.size === 1, Array.from(positions).join(" / "));
    }
    if (original) await page.setViewportSize(original);
  }
  expect(results.filter(r => !r.ok)).toEqual([]);
});

async function cleanUp(set: Record<string, unknown>, label: string) {
  const officer = ctx.officer!.page, buyer = ctx.buyer!.page;
  const ids = [set.cartOrderId, set.quotedOrderId, ...((set.extraOrderIds as number[] | undefined) ?? [])] as Array<number | undefined>;
  for (const id of ids) {
    if (!id) continue;
    // A recorded payment must be refunded in full before the order can be cancelled (business rule).
    const queue = await trpc(officer, "payments.refundQueue");
    const paid = (queue.data ?? []).map((r: any) => r.payment).find((p: any) => p.orderId === id && (p.status === "verified" || p.status === "paid"));
    if (paid) {
      const refundId = crypto.randomUUID();
      const rec = await trpc(officer, "payments.recordRefund", { paymentId: paid.id, refundId, amountCents: paid.amountCents, reason: `${label} cleanup` }, "mutation");
      const pend = rec.ok ? await trpc(officer, "payments.updateRefundStatus", { paymentId: paid.id, refundId, status: "pending" }, "mutation") : rec;
      const done = pend.ok ? await trpc(officer, "payments.updateRefundStatus", { paymentId: paid.id, refundId, status: "completed", confirmationReference: label }, "mutation") : pend;
      record("officer", `cleanup: payment for order #${id} refunded in full`, done.ok, done.ok ? "" : done.message);
      (created.refunds ??= []) as unknown;
      (created.refunds as unknown[]).push({ orderId: id, paymentId: paid.id, refundId });
    }
    const detail = await trpc(officer, "orders.byId", { id });
    if (detail.ok && detail.data?.order?.status === "cancelled") { record("officer", `cleanup: order #${id} already cancelled`, true); continue; }
    const r = await trpc(officer, "orders.updateStatus", { orderId: id, status: "cancelled" }, "mutation");
    record("officer", `cleanup: order #${id} cancelled`, r.ok, r.ok ? "" : r.message);
  }
  if (set.quotationId) {
    const r = await trpc(buyer, "quotations.updateState", { quotationIds: [set.quotationId], action: "archive", side: "buyer" }, "mutation");
    record("buyer", `cleanup: quotation #${set.quotationId} archived`, r.ok, r.ok ? "" : r.message);
  }
  for (const item of (set.savedCart as any[]) ?? []) {
    await trpc(buyer, "cart.add", { productId: item.productId }, "mutation");
    const r = await trpc(buyer, "cart.setQuantity", { productId: item.productId, quantity: item.quantity }, "mutation");
    record("buyer", `cleanup: cart item ${item.productId} restored`, r.ok, r.ok ? "" : r.message);
  }
}

test("7. clean up E2E TEST data and report CSP", async () => {
  await cleanUpEverything();
  record("all", `CSP violations while signed in: ${csp.length}`, csp.length === 0, JSON.stringify(csp.slice(0, 5)));
  expect(results.filter(r => !r.ok)).toEqual([]);
});
