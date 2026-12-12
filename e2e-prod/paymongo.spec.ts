import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

/**
 * Pay Online (instant) → signed simulator → Paid, against production or the local QA stack.
 *
 * Runs only with E2E_PAYMONGO=1 and PAYMONGO_WEBHOOK_SECRET (the server's webhook secret, for the
 * simulator). Never pays a QR code: "paid" comes from scripts/paymongo-simulate.mjs, which signs a
 * test-mode event exactly as PayMongo does. The simulator looks the session up read-only through
 * DATABASE_URL from .env.local, or from E2E_SIM_ENV_FILE (e.g. .env.qa for the local stack).
 *
 * Side effects, all labelled "E2E TEST <stamp>" and undone at the end: the SuperAdmin toggle is
 * switched on and restored; one order is created, refunded in full (recorded only, no money moved)
 * and cancelled.
 */
const env = (k: string) => process.env[k]?.trim() ?? "";
const enabled = env("E2E_PAYMONGO") === "1" && Boolean(env("PAYMONGO_WEBHOOK_SECRET"));
const need = ["E2E_BUYER_EMAIL", "E2E_BUYER_PASSWORD", "E2E_SELLER_EMAIL", "E2E_SELLER_PASSWORD", "E2E_OFFICER_EMAIL", "E2E_OFFICER_PASSWORD", "E2E_SUPERADMIN_EMAIL", "E2E_SUPERADMIN_PASSWORD"].filter(k => !env(k));
const STAMP = new Date().toISOString().replace(/[:.]/g, "").slice(0, 15) + "Z";
const LABEL = `E2E TEST ${STAMP} PayMongo`;
const OUT = "e2e-results";
mkdirSync(OUT, { recursive: true });

const results: Array<{ check: string; ok: boolean; detail?: string }> = [];
const created: Record<string, unknown> = { label: LABEL };
const record = (check: string, ok: boolean, detail = "") => { results.push({ check, ok, detail }); };

async function signIn(page: Page, role: string) {
  await page.goto("/auth");
  await page.getByLabel("Email", { exact: true }).fill(env(`E2E_${role}_EMAIL`));
  await page.locator("#auth-password").fill(env(`E2E_${role}_PASSWORD`));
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
    return body.error ? { ok: false as const, message: body.error.json?.message as string } : { ok: true as const, data: body.result?.data?.json };
  }, { path, input, kind });
}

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

test.describe.configure({ mode: "serial" });
test.skip(!enabled, "Set E2E_PAYMONGO=1 and PAYMONGO_WEBHOOK_SECRET to run the PayMongo scenario.");
test.skip(need.length > 0, `Missing: ${need.join(", ")}`);

test.afterAll(() => {
  writeFileSync(`${OUT}/paymongo-summary.json`, JSON.stringify({ label: LABEL, passed: results.filter(r => r.ok).length, failed: results.filter(r => !r.ok).length, results, created }, null, 2));
});

test("Pay Online (instant) → signed simulator → Paid, then clean up", async ({ browser, baseURL }) => {
  const open = async (role: string) => { const c = await browser.newContext(); const p = await c.newPage(); await signIn(p, role); return { c, p }; };
  const superadmin = await open("SUPERADMIN"), buyer = await open("BUYER"), seller = await open("SELLER"), officer = await open("OFFICER");
  const before = await trpc(superadmin.p, "systemPayment.getSettings");
  expect(before.ok && before.data.paymongoKeyConfigured, "server has PAYMONGO_SECRET_KEY").toBeTruthy();
  created.toggleBefore = before.data.paymongoEnabled;
  const { cashPickupEnabled, cashDeliveryEnabled, onlineEnabled } = before.data;
  let orderId: number | undefined;
  try {
    const on = await trpc(superadmin.p, "systemPayment.updateSettings", { cashPickupEnabled, cashDeliveryEnabled, onlineEnabled, paymongoEnabled: true }, "mutation");
    record("superadmin switched Pay Online (instant) on", on.ok, on.ok ? "" : on.message);

    const mine = await trpc(seller.p, "products.mine");
    const listing = (mine.data ?? []).map((r: any) => r.product ?? r).find((p: any) => p.status === "published" && p.verificationStatus === "approved" && p.visibility === "visible" && !p.deletedAt && p.stockQty >= (p.minOrderQty ?? 1) * 3 && p.allowsPickup !== false && p.onlinePaymentEnabled !== false);
    expect(listing, "seller has a listing that allows online payment and pickup").toBeTruthy();

    const order = await trpc(buyer.p, "orders.create", { items: [{ productId: listing.id, quantity: listing.minOrderQty ?? 1 }], paymentMethod: "online_auto", fulfillmentMethod: "pickup", buyerNote: LABEL, clientRequestId: crypto.randomUUID() }, "mutation");
    record("buyer placed an online_auto order", order.ok, order.ok ? "" : order.message);
    orderId = order.ok ? order.data.orderId : undefined;
    created.orderId = orderId;
    expect(orderId).toBeTruthy();

    await buyer.p.goto(`/orders/${orderId}`); await buyer.p.waitForLoadState("networkidle").catch(() => {});
    const payNow = buyer.p.getByTestId("pay-now");
    record("order page shows Pay now", await payNow.isVisible());
    await blurAndShot(buyer.p, "paymongo-pay-now");
    // Local QA's mock PayMongo returns checkout.paymongo.test; stub that page (no effect on production).
    await buyer.c.route("https://checkout.paymongo.test/**", r => r.fulfill({ status: 200, contentType: "text/html", body: "<h1>PayMongo test checkout (local stub)</h1>" }));
    const isPaymongoHost = (h: string) => h.endsWith("paymongo.com") || h === "checkout.paymongo.test";
    await Promise.all([buyer.p.waitForURL(u => isPaymongoHost(u.hostname), { timeout: 30_000 }), payNow.getByRole("button", { name: "Pay now" }).click()]);
    await buyer.p.waitForLoadState("domcontentloaded").catch(() => {});
    record("Pay now opens PayMongo's hosted checkout", isPaymongoHost(new URL(buyer.p.url()).hostname), new URL(buyer.p.url()).hostname);
    await buyer.p.screenshot({ path: `${OUT}/paymongo-hosted-checkout.png` });

    // Asking again returns the same open session (reused), which gives us its reference.
    const p2 = await buyer.c.newPage(); await p2.goto("/activity");
    const again = await trpc(p2, "payments.startPaymongoCheckout", { orderIds: [orderId] }, "mutation");
    const reference: string | undefined = again.ok ? again.data.reference : undefined;
    record("open session reused for the same order", again.ok && again.data.reused === true, again.ok ? "" : again.message);
    created.reference = reference;

    const sim = execFileSync("node", ["scripts/paymongo-simulate.mjs", "--reference", String(reference), "--event", "paid", "--url", String(baseURL), ...(env("E2E_SIM_ENV_FILE") ? ["--env-file", env("E2E_SIM_ENV_FILE")] : [])], { encoding: "utf8", env: process.env }).trim();
    record("signed simulator 'paid' accepted by the webhook", /HTTP 200 .*"paid"/.test(sim), sim.replace(/https?:\/\/\S+/, "<url>"));

    const ret = await buyer.c.newPage();
    await ret.goto(`/payment/return?ref=${reference}`);
    await ret.waitForURL(u => u.pathname === `/orders/${orderId}`, { timeout: 30_000 }).catch(() => {});
    await ret.waitForLoadState("networkidle").catch(() => {});
    const paidShown = /Paid/.test(await ret.locator("body").innerText());
    record("return page lands on the order showing Paid", ret.url().endsWith(`/orders/${orderId}`) && paidShown, new URL(ret.url()).pathname);
    await blurAndShot(ret, "paymongo-order-paid");
    const detail = await trpc(ret, "orders.byId", { id: orderId });
    record("order payment status is paid", detail.ok && detail.data?.order?.paymentStatus === "paid", detail.ok ? detail.data?.order?.paymentStatus : detail.message);
  } finally {
    if (orderId) {
      const queue = await trpc(officer.p, "payments.refundQueue");
      const paid = (queue.data ?? []).map((r: any) => r.payment).find((p: any) => p.orderId === orderId && p.status === "verified");
      if (paid) {
        const refundId = crypto.randomUUID();
        const rec = await trpc(officer.p, "payments.recordRefund", { paymentId: paid.id, refundId, amountCents: paid.amountCents, reason: `${LABEL} cleanup (simulated payment, no money moved)` }, "mutation");
        const pend = rec.ok ? await trpc(officer.p, "payments.updateRefundStatus", { paymentId: paid.id, refundId, status: "pending" }, "mutation") : rec;
        const done = pend.ok ? await trpc(officer.p, "payments.updateRefundStatus", { paymentId: paid.id, refundId, status: "completed", confirmationReference: LABEL }, "mutation") : pend;
        record(`cleanup: simulated payment for order #${orderId} recorded as refunded`, done.ok, done.ok ? "" : done.message);
      }
      const cancel = await trpc(officer.p, "orders.updateStatus", { orderId, status: "cancelled" }, "mutation");
      record(`cleanup: order #${orderId} cancelled`, cancel.ok, cancel.ok ? "" : cancel.message);
    }
    const restore = await trpc(superadmin.p, "systemPayment.updateSettings", { cashPickupEnabled, cashDeliveryEnabled, onlineEnabled, paymongoEnabled: Boolean(created.toggleBefore) }, "mutation");
    record(`cleanup: Pay Online (instant) toggle restored to ${created.toggleBefore ? "on" : "off"}`, restore.ok, restore.ok ? "" : restore.message);
    for (const x of [superadmin, buyer, seller, officer]) await x.c.close().catch(() => {});
  }
  expect(results.filter(r => !r.ok)).toEqual([]);
});
