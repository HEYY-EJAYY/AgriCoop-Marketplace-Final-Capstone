import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

/**
 * Tidies the buyer's and seller's inboxes after test runs. Opt-in: E2E_CLEAN_TEST_DATA=1.
 * Only touches rows whose buyer note starts with "E2E TEST", and only archives them in each user's own
 * view (Restore brings them back). Nothing is deleted; open test orders are reported, not changed.
 */
const env = (k: string) => process.env[k]?.trim() ?? "";
const isTest = (note: unknown) => typeof note === "string" && note.startsWith("E2E TEST ");
const summary: Record<string, unknown> = {};

async function trpc(page: Page, path: string, input?: unknown, kind: "query" | "mutation" = "query") {
  return page.evaluate(async ({ path, input, kind }) => {
    const key = Object.keys(localStorage).find(k => /auth-token$/.test(k));
    const token = key ? JSON.parse(localStorage.getItem(key) || "{}").access_token : null;
    const headers: Record<string, string> = { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) };
    const enc = input === undefined ? {} : { json: input };
    const r = kind === "query"
      ? await fetch(`/api/trpc/${path}?input=${encodeURIComponent(JSON.stringify(enc))}`, { headers })
      : await fetch(`/api/trpc/${path}`, { method: "POST", headers, body: JSON.stringify(enc) });
    const body = await r.json().catch(() => ({}));
    if (body.error || !r.ok) throw new Error(`${path}: ${body.error?.json?.message ?? r.status}`);
    return body.result?.data?.json as any;
  }, { path, input, kind });
}

async function signIn(page: Page, role: "BUYER" | "SELLER") {
  await page.goto("/auth");
  await page.getByLabel("Email", { exact: true }).fill(env(`E2E_${role}_EMAIL`));
  await page.locator("#auth-password").fill(env(`E2E_${role}_PASSWORD`));
  await page.getByRole("button", { name: /^Sign in$/ }).click();
  await page.waitForURL(u => !u.pathname.startsWith("/auth"), { timeout: 90_000 }).catch(async error => { await page.locator("#auth-password").fill("").catch(() => {}); throw error; });
  await page.waitForLoadState("networkidle").catch(() => {});
}

const inBatches = async (ids: number[], run: (batch: number[]) => Promise<unknown>) => {
  for (let i = 0; i < ids.length; i += 50) await run(ids.slice(i, i + 50));
};

test("archive leftover E2E TEST data in the buyer's and seller's views", async ({ browser }) => {
  test.skip(env("E2E_CLEAN_TEST_DATA") !== "1", "Set E2E_CLEAN_TEST_DATA=1 to tidy up.");
  const buyer = await (await browser.newContext()).newPage(), seller = await (await browser.newContext()).newPage();
  await signIn(buyer, "BUYER"); await signIn(seller, "SELLER");
  const quotes = async (page: Page, path: string) => ((await trpc(page, path)) as any[]).map(r => r.quotation).filter(q => isTest(q.buyerNote));

  // Close open test quotations first, so nobody is left waiting for an answer.
  let closed = 0;
  for (const q of await quotes(seller, "quotations.sellerMine")) {
    if (q.status !== "requested") continue;
    await trpc(seller, "quotations.respond", { quotationId: q.id, quotedPriceCents: 100, sellerNote: "Test data cleanup", status: "declined" }, "mutation"); closed += 1;
  }
  for (const q of await quotes(buyer, "quotations.buyerMine")) {
    if (q.status !== "responded") continue;
    await trpc(buyer, "quotations.decide", { quotationId: q.id, status: "declined" }, "mutation"); closed += 1;
  }
  summary.quotationsClosed = closed;

  const quotationIds = new Set<number>(), orderIds = new Set<number>(), open = new Set<number>();
  for (const [page, side] of [[buyer, "buyer"], [seller, "seller"]] as const) {
    const qs = await quotes(page, `quotations.${side}Mine`);
    await inBatches(qs.map(q => q.id), ids => trpc(page, "quotations.updateState", { quotationIds: ids, action: "archive", side }, "mutation"));
    const testOrders = ((await trpc(page, `orders.${side}Mine`)) as any[]).map(r => r.order ?? r).filter(o => isTest(o.buyerNote));
    const finished = testOrders.filter(o => o.status === "completed" || o.status === "cancelled").map(o => o.id);
    testOrders.filter(o => !finished.includes(o.id)).forEach(o => open.add(o.id));
    await inBatches(finished, ids => trpc(page, side === "buyer" ? "orders.updateArchive" : "orders.sellerUpdateArchive", { orderIds: ids, action: "archive" }, "mutation"));
    for (const archived of [false, true]) {
      ((await trpc(page, `quotations.${side}Mine`, { archived })) as any[]).map(r => r.quotation).filter(q => isTest(q.buyerNote)).forEach(q => quotationIds.add(q.id));
      ((await trpc(page, `orders.${side}Mine`, { archived })) as any[]).map(r => r.order ?? r).filter(o => isTest(o.buyerNote)).forEach(o => orderIds.add(o.id));
    }
    const threads = ((await trpc(page, "conversations.mine", { kind: "messages" })) as any[]).map(r => r.conversation ?? r)
      .filter(c => (c.quotationId && quotationIds.has(c.quotationId)) || (c.orderId && orderIds.has(c.orderId)));
    await inBatches(threads.map(c => c.id), ids => trpc(page, "conversations.updateInbox", { threadIds: ids, action: "archive" }, "mutation"));
    summary[side] = { quotationsArchived: qs.length, ordersArchived: finished.length, conversationsArchived: threads.length };
    expect(await quotes(page, `quotations.${side}Mine`)).toHaveLength(0);
  }
  summary.openTestOrders = Array.from(open);
  console.log(`cleanup ${JSON.stringify(summary)}`);
  mkdirSync("e2e-results", { recursive: true });
  writeFileSync("e2e-results/cleanup-summary.json", JSON.stringify(summary, null, 2));
});
