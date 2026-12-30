import { expect, test, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

/**
 * Realtime across users, on production (or the local QA stack): two or more browser contexts are
 * signed in at the same time, one acts, and the other must update WITHOUT a reload within 5 s.
 * Every case records its measured latency (action committed → DOM updated in the other context)
 * to e2e-results/realtime-summary.json.
 *
 * Credentials: E2E_{BUYER,SELLER,OFFICER,SUPERADMIN}_{EMAIL,PASSWORD} (.env.e2e or GitHub secrets).
 * PayMongo case: only with E2E_PAYMONGO=1 and PAYMONGO_WEBHOOK_SECRET (signed simulator, no money).
 * Test data is labelled "E2E TEST <stamp> RT" and cleaned up in afterAll (orders refunded/cancelled,
 * quotation archived, listing deleted, threads archived, PayMongo toggle restored).
 */
type Role = "buyer" | "seller" | "officer" | "superadmin";
const ROLES: Role[] = ["buyer", "seller", "officer", "superadmin"];
const env = (k: string) => process.env[k]?.trim() ?? "";
const creds = (r: Role) => ({ email: env(`E2E_${r.toUpperCase()}_EMAIL`), password: env(`E2E_${r.toUpperCase()}_PASSWORD`) });
const missing = ROLES.flatMap(r => [!creds(r).email && `E2E_${r.toUpperCase()}_EMAIL`, !creds(r).password && `E2E_${r.toUpperCase()}_PASSWORD`].filter(Boolean));
const STAMP = new Date().toISOString().replace(/[:.]/g, "").slice(0, 15) + "Z";
const LABEL = `E2E TEST ${STAMP} RT`;
const OUT = "e2e-results";
const BUDGET_MS = Number(process.env.E2E_RT_BUDGET_MS || 5_000);
mkdirSync(OUT, { recursive: true });

const cases: Array<{ case: string; ok: boolean; latencyMs: number | null; detail?: string }> = [];
const notes: Array<{ check: string; ok: boolean; detail?: string }> = [];
const created: Record<string, unknown> = { label: LABEL };
const ctx: Partial<Record<Role | "guest", { context: BrowserContext; page: Page }>> = {};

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
    return body.error ? { ok: false as const, message: body.error.json?.message as string, data: undefined as any } : { ok: true as const, data: body.result?.data?.json, message: "" };
  }, { path, input, kind });
}

async function signIn(browser: Browser, role: Role) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/auth");
  await page.getByLabel("Email", { exact: true }).fill(creds(role).email);
  await page.locator("#auth-password").fill(creds(role).password);
  await page.getByRole("button", { name: /^Sign in$/ }).click();
  // On a failed sign-in, wipe the typed password first: Playwright's error-context page snapshot records field values.
  await page.waitForURL(u => !u.pathname.startsWith("/auth"), { timeout: 90_000 }).catch(async error => { await page.locator("#auth-password").fill("").catch(() => {}); throw error; });
  await page.waitForLoadState("networkidle").catch(() => {});
  const dlg = page.getByRole("alertdialog");
  if (await dlg.isVisible().catch(() => false)) {
    await page.getByRole("checkbox", { name: "I've read and agree to the Privacy Notice" }).check();
    await page.getByRole("button", { name: "Agree and continue" }).click();
    await dlg.waitFor({ state: "hidden" });
  }
  ctx[role] = { context, page };
  return page;
}

/** Opens `path` and waits until the realtime socket is subscribed. */
async function openLive(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle").catch(() => {});
  // The socket state is mirrored on <html data-realtime-status> (there is no visible badge).
  await page.waitForFunction(() => document.documentElement.dataset.realtimeStatus === "live", undefined, { timeout: 30_000 });
  // Let the reconcile-on-subscribe refetch settle so it can't be mistaken for a live update.
  await page.waitForTimeout(1500);
}

/**
 * Runs `act` (in another context), then waits for each watcher's target without any navigation.
 * Latency = time from `act` resolving (the write is committed) to the element being visible.
 */
type Watch = { name: string; watcher: Page; target: () => Locator };
async function measureAll(act: () => Promise<void>, watches: Watch[]) {
  const navs = new Map<Page, number>();
  const handlers = watches.map(w => {
    const h = (frame: { parentFrame(): unknown }) => { if (!frame.parentFrame()) navs.set(w.watcher, (navs.get(w.watcher) ?? 0) + 1); };
    w.watcher.on("framenavigated", h);
    return () => w.watcher.off("framenavigated", h);
  });
  try {
    await act();
    const t0 = Date.now();
    await Promise.all(watches.map(async w => {
      const seen = await w.target().first().waitFor({ state: "visible", timeout: BUDGET_MS }).then(() => true, () => false);
      const latency = seen ? Date.now() - t0 : null;
      const n = navs.get(w.watcher) ?? 0;
      cases.push({ case: w.name, ok: seen && n === 0, latencyMs: latency, detail: n ? `${n} navigation(s) in the watching window` : seen ? "" : `not visible within ${BUDGET_MS} ms` });
    }));
  } catch (error) {
    for (const w of watches) cases.push({ case: w.name, ok: false, latencyMs: null, detail: String((error as Error)?.message ?? error).slice(0, 200) });
  } finally {
    handlers.forEach(off => off());
  }
}
const measure = (name: string, watcher: Page, target: () => Locator, act: () => Promise<void>) => measureAll(act, [{ name, watcher, target }]);

const bellLabel = (page: Page) => page.getByRole("button", { name: /^Notifications/ }).first().getAttribute("aria-label");

test.describe.configure({ mode: "serial" });
test.skip(missing.length > 0, `Missing: ${missing.join(", ")}`);

test.afterAll(async () => {
  const officer = ctx.officer?.page, buyer = ctx.buyer?.page, seller = ctx.seller?.page, superadmin = ctx.superadmin?.page;
  try {
    for (const id of ((created.orderIds as number[]) ?? [])) {
      if (!officer) break;
      const queue = await trpc(officer, "payments.refundQueue");
      const paid = (queue.data ?? []).map((r: any) => r.payment).find((p: any) => p.orderId === id && (p.status === "verified" || p.status === "paid"));
      if (paid) {
        const refundId = crypto.randomUUID();
        const rec = await trpc(officer, "payments.recordRefund", { paymentId: paid.id, refundId, amountCents: paid.amountCents, reason: `${LABEL} cleanup (no money moved)` }, "mutation");
        const pend = rec.ok ? await trpc(officer, "payments.updateRefundStatus", { paymentId: paid.id, refundId, status: "pending" }, "mutation") : rec;
        const done = pend.ok ? await trpc(officer, "payments.updateRefundStatus", { paymentId: paid.id, refundId, status: "completed", confirmationReference: LABEL }, "mutation") : pend;
        notes.push({ check: `cleanup: order #${id} payment refunded (recorded)`, ok: done.ok, detail: done.message });
      }
      const detail = await trpc(officer, "orders.byId", { id });
      if (detail.ok && detail.data?.order?.status === "cancelled") continue;
      const r = await trpc(officer, "orders.updateStatus", { orderId: id, status: "cancelled" }, "mutation");
      notes.push({ check: `cleanup: order #${id} cancelled`, ok: r.ok, detail: r.message });
    }
    if (created.quotationId && buyer) {
      const r = await trpc(buyer, "quotations.updateState", { quotationIds: [created.quotationId], action: "archive", side: "buyer" }, "mutation");
      notes.push({ check: `cleanup: quotation #${created.quotationId} archived`, ok: r.ok, detail: r.message });
    }
    if (created.productId && seller) {
      const r = await trpc(seller, "products.softDelete", { id: created.productId }, "mutation");
      notes.push({ check: `cleanup: listing #${created.productId} deleted`, ok: r.ok, detail: r.message });
    }
    if (created.conversationId) {
      for (const page of [buyer, seller]) {
        if (!page) continue;
        const r = await trpc(page, "conversations.updateInbox", { threadIds: [created.conversationId], action: "archive" }, "mutation");
        notes.push({ check: `cleanup: thread #${created.conversationId} archived`, ok: r.ok, detail: r.message });
      }
    }
    if (created.paymongoSettings && superadmin) {
      const r = await trpc(superadmin, "systemPayment.updateSettings", created.paymongoSettings, "mutation");
      notes.push({ check: "cleanup: Pay Online (instant) toggle restored", ok: r.ok, detail: r.message });
    }
  } finally {
    const latencies = cases.map(c => c.latencyMs).filter((n): n is number => n !== null).sort((a, b) => a - b);
    writeFileSync(`${OUT}/realtime-summary.json`, JSON.stringify({
      label: LABEL,
      budgetMs: BUDGET_MS,
      passed: cases.filter(c => c.ok).length,
      failed: cases.filter(c => !c.ok).length,
      medianMs: latencies.length ? latencies[Math.floor(latencies.length / 2)] : null,
      maxMs: latencies.at(-1) ?? null,
      cases,
      notes,
      created,
    }, null, 2));
    for (const key of Object.keys(ctx) as Array<keyof typeof ctx>) await ctx[key]?.context.close().catch(() => {});
  }
});

test("1. everyone signs in and goes Live", async ({ browser }) => {
  for (const role of ROLES) await signIn(browser, role);
  const guestContext = await browser.newContext();
  ctx.guest = { context: guestContext, page: await guestContext.newPage() };
  await openLive(ctx.buyer!.page, "/dashboard");
  await expect(ctx.buyer!.page.locator("html")).toHaveAttribute("data-realtime-status", "live");
  // No realtime badge in the header any more.
  await expect(ctx.buyer!.page.getByTestId("realtime-status")).toHaveCount(0);
});

test("2. order: placed → seller + officer; ready → buyer; cash recorded → buyer Paid; badge", async () => {
  const buyer = ctx.buyer!.page, seller = ctx.seller!.page, officer = ctx.officer!.page;
  const officerOrders = await ctx.officer!.context.newPage();
  const mine = await trpc(seller, "products.mine");
  const listing = (mine.data ?? []).map((r: any) => r.product ?? r).find((p: any) => p.status === "published" && p.verificationStatus === "approved" && p.visibility === "visible" && !p.deletedAt && p.stockQty >= (p.minOrderQty ?? 1) * 3 && p.allowsPickup !== false && p.onlinePaymentEnabled !== false);
  expect(listing, "seller has a published, in-stock pickup listing that allows online payment").toBeTruthy();
  created.listingId = listing.id;
  created.listingMinQty = listing.minOrderQty ?? 1;

  await openLive(seller, "/dashboard?tab=orders");
  await openLive(officerOrders, "/dashboard?section=orders");
  let orderId = 0;
  const place = async () => {
    const r = await trpc(buyer, "orders.create", { items: [{ productId: listing.id, quantity: listing.minOrderQty ?? 1 }], paymentMethod: "cash_pickup", fulfillmentMethod: "pickup", buyerNote: LABEL, clientRequestId: crypto.randomUUID() }, "mutation");
    expect(r.ok, r.message).toBeTruthy();
    orderId = r.data.orderId;
    created.orderIds = [orderId];
  };
  await measureAll(place, [
    { name: "buyer places order → seller dashboard shows it", watcher: seller, target: () => seller.getByRole("link", { name: new RegExp(`^Order #${orderId}\\b`) }) },
    { name: "buyer places order → officer dashboard shows it", watcher: officerOrders, target: () => officerOrders.getByText(new RegExp(`Order #${orderId}\\b`)) },
  ]);

  const approve = await trpc(officer, "orders.updateStatus", { orderId, status: "confirmed" }, "mutation");
  notes.push({ check: "officer approved the order", ok: approve.ok, detail: approve.message });

  await openLive(buyer, `/orders/${orderId}`);
  const badgeBefore = await bellLabel(buyer);
  await measureAll(async () => {
    const r = await trpc(seller, "orders.updateStatus", { orderId, status: "ready" }, "mutation");
    expect(r.ok, r.message).toBeTruthy();
  }, [
    { name: "seller marks ready → buyer order page shows Ready", watcher: buyer, target: () => buyer.locator(".status-pill.status-ready") },
    { name: "notification badge count updates live (buyer)", watcher: buyer, target: () => buyer.locator(`button[aria-label^="Notifications"]:not([aria-label="${badgeBefore ?? ""}"])`) },
  ]);

  await measure("officer records cash → buyer sees Paid", buyer, () => buyer.locator(".status-pill.status-paid").or(buyer.getByText(/^Paid$/)), async () => {
    const r = await trpc(officer, "payments.recordCashReceipt", { orderId, note: LABEL }, "mutation");
    expect(r.ok, r.message).toBeTruthy();
  });
  await officerOrders.close();
});

test("3. chat: buyer → seller and seller → buyer", async () => {
  const buyer = ctx.buyer!.page, seller = ctx.seller!.page;
  const orderId = (created.orderIds as number[])[0];
  const open = await trpc(buyer, "conversations.openForOrder", { orderId }, "mutation");
  expect(open.ok, open.message).toBeTruthy();
  const conversationId = open.data.conversationId as number;
  created.conversationId = conversationId;
  await openLive(seller, `/messages?id=${conversationId}`);
  await openLive(buyer, `/messages?id=${conversationId}`);
  const fromBuyer = `${LABEL} hello from buyer`;
  await measure("chat: buyer's message appears for seller", seller, () => seller.getByText(fromBuyer), async () => {
    const r = await trpc(buyer, "conversations.send", { conversationId, body: fromBuyer }, "mutation");
    expect(r.ok, r.message).toBeTruthy();
  });
  const fromSeller = `${LABEL} reply from seller`;
  await measure("chat: seller's reply appears for buyer", buyer, () => buyer.getByText(fromSeller), async () => {
    const r = await trpc(seller, "conversations.send", { conversationId, body: fromSeller }, "mutation");
    expect(r.ok, r.message).toBeTruthy();
  });
});

test("4. quotation request → seller; response → buyer", async () => {
  const buyer = ctx.buyer!.page, seller = ctx.seller!.page;
  const productId = created.listingId as number;
  const p = await trpc(buyer, "marketplace.byId", { id: productId });
  const product = p.data?.product ?? p.data;
  await openLive(seller, "/dashboard?tab=quotations");
  await openLive(buyer, "/activity");
  await buyer.locator("#quotations").getByRole("tab", { name: /^Responded/ }).click();
  await measure("quotation request appears for seller", seller, () => seller.getByText(`${LABEL} quote`), async () => {
    const r = await trpc(buyer, "quotations.request", { productId, requestedQty: product.minOrderQty ?? 1, buyerNote: `${LABEL} quote` }, "mutation");
    expect(r.ok, r.message).toBeTruthy();
  });
  const sq = await trpc(seller, "quotations.sellerMine");
  const quote = (sq.data ?? []).find((r: any) => r.quotation.buyerNote === `${LABEL} quote`)?.quotation;
  created.quotationId = quote?.id;
  const acceptBefore = await buyer.getByRole("button", { name: "Accept quote" }).count();
  await measure("quotation response appears for buyer", buyer, () => buyer.getByRole("button", { name: "Accept quote" }).nth(acceptBefore), async () => {
    const r = await trpc(seller, "quotations.respond", { quotationId: quote.id, quotedPriceCents: product.priceCents, sellerNote: LABEL, status: "responded" }, "mutation");
    expect(r.ok, r.message).toBeTruthy();
  });
});

test("5. new listing → officer review queue; approved → guest marketplace after refresh", async () => {
  const seller = ctx.seller!.page, officer = ctx.officer!.page, guest = ctx.guest!.page;
  const name = `RT Test Pechay ${STAMP.slice(9, 15)}`;
  await openLive(officer, "/dashboard?section=products");
  await measure("new listing appears in officer review queue", officer, () => officer.getByText(name), async () => {
    const r = await trpc(seller, "products.create", { name, category: "Vegetables", variety: "Native", description: `${LABEL} realtime check listing. Removed automatically.`, unit: "kg", priceCents: 5000, stockQty: 10, minOrderQty: 1, submitForVerification: true }, "mutation");
    expect(r.ok, r.message).toBeTruthy();
    created.productId = r.data?.id ?? r.data?.productId ?? r.data?.product?.id;
  });
  if (!created.productId) {
    const mine = await trpc(seller, "products.mine");
    created.productId = (mine.data ?? []).map((r: any) => r.product ?? r).find((p: any) => p.name === name)?.id;
  }
  const review = await trpc(officer, "admin.reviewProduct", { productId: created.productId, decision: "approved" }, "mutation");
  notes.push({ check: "officer approved the listing", ok: review.ok, detail: review.message });
  // The public catalogue is edge-cached (s-maxage=30, stale-while-revalidate=120), so a guest may need
  // refreshes for up to ~2.5 minutes. Refresh every 10 s and record how long it took.
  const approvedAt = Date.now();
  let visible = false;
  while (!visible && Date.now() - approvedAt < 180_000) {
    await guest.goto(`/marketplace?q=${encodeURIComponent(name)}`);
    await guest.waitForLoadState("networkidle").catch(() => {});
    visible = await guest.getByText(name).first().waitFor({ timeout: 5_000 }).then(() => true, () => false);
    if (!visible) await guest.waitForTimeout(10_000);
  }
  cases.push({ case: "approved listing visible to a guest after refresh (edge cache ≤150 s)", ok: review.ok && visible, latencyMs: visible ? Date.now() - approvedAt : null, detail: visible ? "includes public edge-cache delay; not a live push" : "not on /marketplace after 180 s" });
});

test("6. PayMongo: simulator paid → buyer's return page flips to Paid", async ({ baseURL }) => {
  test.skip(!(env("E2E_PAYMONGO") === "1" && env("PAYMONGO_WEBHOOK_SECRET")), "Set E2E_PAYMONGO=1 and PAYMONGO_WEBHOOK_SECRET");
  const superadmin = ctx.superadmin!.page, buyer = ctx.buyer!.page;
  const settings = await trpc(superadmin, "systemPayment.getSettings");
  expect(settings.ok && settings.data.paymongoKeyConfigured, "server has PAYMONGO_SECRET_KEY").toBeTruthy();
  const { cashPickupEnabled, cashDeliveryEnabled, onlineEnabled, paymongoEnabled } = settings.data;
  created.paymongoSettings = { cashPickupEnabled, cashDeliveryEnabled, onlineEnabled, paymongoEnabled: Boolean(paymongoEnabled) };
  const on = await trpc(superadmin, "systemPayment.updateSettings", { cashPickupEnabled, cashDeliveryEnabled, onlineEnabled, paymongoEnabled: true }, "mutation");
  expect(on.ok, on.message).toBeTruthy();
  const order = await trpc(buyer, "orders.create", { items: [{ productId: created.listingId, quantity: created.listingMinQty }], paymentMethod: "online_auto", fulfillmentMethod: "pickup", buyerNote: LABEL, clientRequestId: crypto.randomUUID() }, "mutation");
  expect(order.ok, order.message).toBeTruthy();
  const orderId = order.data.orderId as number;
  (created.orderIds as number[]).push(orderId);
  const session = await trpc(buyer, "payments.startPaymongoCheckout", { orderIds: [orderId] }, "mutation");
  expect(session.ok, session.message).toBeTruthy();
  const reference = session.data.reference as string;
  await openLive(buyer, `/payment/return?ref=${reference}`);
  let navigatedToOrder = 0;
  const t0holder = { t0: 0 };
  const sim = () => {
    const out = execFileSync("node", ["scripts/paymongo-simulate.mjs", "--reference", reference, "--event", "paid", "--url", String(baseURL), ...(env("E2E_SIM_ENV_FILE") ? ["--env-file", env("E2E_SIM_ENV_FILE")] : [])], { encoding: "utf8", env: process.env }).trim();
    notes.push({ check: "signed simulator 'paid' accepted", ok: /HTTP 200 .*"paid"/.test(out), detail: out.replace(/https?:\/\/\S+/, "<url>") });
    t0holder.t0 = Date.now();
  };
  sim();
  // The page shows "Payment received" in place, then routes to the order (an in-app route change, not a reload).
  // The return page shows "Payment received" and then routes (in-app, no reload) to the order page.
  const seen = await Promise.race([
    buyer.getByRole("heading", { name: "Payment received" }).first().waitFor({ timeout: BUDGET_MS }).then(() => true),
    buyer.waitForURL(u => u.pathname === `/orders/${orderId}`, { timeout: BUDGET_MS }).then(() => true),
  ]).catch(() => false);
  const latency = seen ? Date.now() - t0holder.t0 : null;
  await buyer.waitForURL(u => u.pathname === `/orders/${orderId}`, { timeout: 5_000 }).catch(() => {});
  navigatedToOrder = buyer.url().includes(`/orders/${orderId}`) ? 1 : 0;
  cases.push({ case: "PayMongo paid event → buyer return page shows Paid", ok: seen, latencyMs: latency, detail: navigatedToOrder ? "routed to the order page" : "" });
});

test("7. all realtime cases within 5 s", async () => {
  expect(cases.filter(c => !c.ok), JSON.stringify(cases, null, 2)).toEqual([]);
});
