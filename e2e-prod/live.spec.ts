import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

/**
 * Live updates: a chat message and its notification reach the other person's open page without a reload.
 * Uses the order chat of the most recent order between the E2E buyer and seller (the roles suite creates one).
 * Leaves one chat message labelled "E2E TEST <stamp> live check"; the test quotation is declined and archived
 * and its notification marked read.
 */
const env = (k: string) => process.env[k]?.trim() ?? "";
const need = ["E2E_BUYER_EMAIL", "E2E_BUYER_PASSWORD", "E2E_SELLER_EMAIL", "E2E_SELLER_PASSWORD"].filter(k => !env(k));
const STAMP = new Date().toISOString().replace(/[:.]/g, "").slice(0, 15) + "Z";
const LABEL = `E2E TEST ${STAMP} live check`;
const OUT = "e2e-results";
mkdirSync(OUT, { recursive: true });
const results: Array<{ check: string; ok: boolean; detail?: string }> = [];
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

const unreadFromLabel = (label: string | null) => Number(/(\d+) unread/.exec(label ?? "")?.[1] ?? 0);

test.skip(need.length > 0, `Missing: ${need.join(", ")}`);
test.afterAll(() => {
  writeFileSync(`${OUT}/live-summary.json`, JSON.stringify({ label: LABEL, passed: results.filter(r => r.ok).length, failed: results.filter(r => !r.ok).length, results }, null, 2));
});

test("chat message and notification arrive without a reload", async ({ browser }) => {
  const buyerCtx = await browser.newContext(), sellerCtx = await browser.newContext();
  const buyer = await buyerCtx.newPage(), seller = await sellerCtx.newPage();
  try {
    await signIn(buyer, "BUYER"); await signIn(seller, "SELLER");
    const bOrders = await trpc(buyer, "orders.buyerMine");
    const sOrders = await trpc(seller, "orders.sellerMine");
    const ids = (rows: any) => new Set(((rows?.items ?? rows) ?? []).map((r: any) => (r.order ?? r).id));
    const shared = [...ids(bOrders.data)].filter(id => ids(sOrders.data).has(id)).sort((a: any, b: any) => b - a);
    expect(shared.length, "buyer and seller share at least one order").toBeGreaterThan(0);
    const thread = await trpc(buyer, "conversations.openForOrder", { orderId: shared[0] }, "mutation");
    expect(thread.ok, thread.ok ? "" : thread.message).toBeTruthy();
    const conversationId = thread.data.conversationId;

    await buyer.goto(`/messages?id=${conversationId}`);
    await buyer.waitForLoadState("networkidle").catch(() => {});
    await buyer.getByPlaceholder("Write a message…").waitFor({ timeout: 20_000 }).catch(() => {});
    const bell = buyer.getByRole("button", { name: /^Notifications/ }).first();
    let reloads = 0;
    buyer.on("framenavigated", f => { if (f === buyer.mainFrame()) reloads += 1; });

    const sentAt = Date.now();
    const sent = await trpc(seller, "conversations.send", { conversationId, body: LABEL }, "mutation");
    record("seller sent a chat message", sent.ok, sent.ok ? "" : sent.message);

    const arrived = await buyer.getByText(LABEL).first().waitFor({ timeout: 45_000 }).then(() => true).catch(() => false);
    record("message appears on the buyer's open chat without a reload", arrived && reloads === 0, `${Math.round((Date.now() - sentAt) / 1000)} s`);

    await buyer.screenshot({ path: `${OUT}/live-chat-arrived.png` });

    // Notification: the seller answers a quotation the buyer asked for; the buyer's bell must update in place.
    const mine = await trpc(seller, "products.mine");
    // Pick a listing that is actually on sale right now (stock not held by open orders).
    let listing: any = null;
    for (const p of (mine.data ?? []).map((r: any) => r.product ?? r)) {
      if (p.status !== "published" || p.verificationStatus !== "approved" || p.visibility !== "visible" || p.deletedAt) continue;
      const live = await trpc(buyer, "marketplace.byId", { id: p.id });
      if (live.ok) { listing = (live.data?.product ?? live.data); break; }
    }
    expect(listing, "seller has a listing on sale").toBeTruthy();
    const req = await trpc(buyer, "quotations.request", { productId: listing.id, requestedQty: listing.minOrderQty ?? 1, buyerNote: LABEL }, "mutation");
    const quotes = await trpc(buyer, "quotations.buyerMine");
    // Only ever touch the quotation this run created (matched by its unique label).
    const quotationId = ((quotes.data ?? []) as any[]).map(r => r.quotation ?? r).find(q => q.buyerNote === LABEL)?.id;
    record("buyer asked for a quotation", req.ok && Boolean(quotationId), req.ok ? "" : req.message);
    await buyer.goto("/activity"); await buyer.waitForLoadState("networkidle").catch(() => {});
    reloads = 0;
    const unreadBefore = unreadFromLabel(await bell.getAttribute("aria-label"));
    const respondedAt = Date.now();
    expect(quotationId, "this run's quotation exists").toBeTruthy();
    const resp = await trpc(seller, "quotations.respond", { quotationId, quotedPriceCents: Math.max(100, listing.priceCents ?? 100), status: "responded" }, "mutation");
    record("seller answered the quotation", resp.ok, resp.ok ? "" : resp.message);
    let unreadAfter = unreadBefore;
    const deadline = Date.now() + 45_000;
    while (Date.now() < deadline) {
      unreadAfter = unreadFromLabel(await bell.getAttribute("aria-label"));
      if (unreadAfter > unreadBefore) break;
      await buyer.waitForTimeout(1000);
    }
    record("buyer's notification bell count rises without a reload", unreadAfter > unreadBefore && reloads === 0, `${unreadBefore} → ${unreadAfter} after ${Math.round((Date.now() - respondedAt) / 1000)} s`);
    await buyer.screenshot({ path: `${OUT}/live-notification-arrived.png` });

    // Clean up: decline and archive the quotation; mark its notification read.
    if (quotationId) {
      const dec = await trpc(buyer, "quotations.decide", { quotationId, status: "declined" }, "mutation");
      const arc = await trpc(buyer, "quotations.updateState", { quotationIds: [quotationId], action: "archive", side: "buyer" }, "mutation");
      record(`cleanup: quotation #${quotationId} declined and archived`, dec.ok && arc.ok, [dec, arc].filter(r => !r.ok).map(r => (r as any).message).join("; "));
    }
    const notes = await trpc(buyer, "notifications.mine");
    const ours = ((notes.data ?? []) as any[]).filter(n => n.isRead === 0 && n.relatedEntityType === "quotation" && n.relatedEntityId === quotationId);
    if (ours.length) await trpc(buyer, "notifications.setRead", { ids: ours.map(n => n.id), isRead: 1 }, "mutation");
  } finally {
    await buyerCtx.close(); await sellerCtx.close();
  }
  expect(results.filter(r => !r.ok)).toEqual([]);
});
