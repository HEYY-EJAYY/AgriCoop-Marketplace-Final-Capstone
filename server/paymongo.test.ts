import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  buildCheckoutSessionBody,
  computePaymongoSignature,
  handlePaymongoWebhook,
  parseSignatureHeader,
  paymongoStatusForBuyer,
  PaymongoError,
  SESSION_REUSE_WINDOW_MS,
  startPaymongoCheckout,
  verifyPaymongoSignature,
  type AttemptRow,
  type CheckoutOrderRow,
  type PaidOrderUpdate,
  type PaymongoStore,
} from "./paymongo";
import {
  methodsForListings,
  normalizePaymentMethodInput,
  paymentMethodAvailability,
  paymentMethodLabel,
  paymentMethodsForFulfillment,
  PAYMENT_METHOD_HELPERS,
  type SystemPaymentAvailability,
} from "../shared/paymentMethods";
import { isPaymongoKeyConfigured } from "./systemPayment";

const SECRET = "whsk_test_secret_for_unit_tests";
const NOW = 1_765_000_000;
const REF = "2f6c1c64-6a5b-4c39-9a51-6f0b8d1e2a10";
const SESSION = "cs_test_session_1";

// ---------------------------------------------------------------------------------------------
// In-memory store
// ---------------------------------------------------------------------------------------------

function makeStore(init?: { orders?: CheckoutOrderRow[]; attempts?: AttemptRow[] }) {
  const ordersById = new Map((init?.orders ?? []).map(order => [order.orderId, { ...order }]));
  const attempts: AttemptRow[] = (init?.attempts ?? []).map(attempt => ({ ...attempt }));
  const events = new Set<string>();
  const calls = { paid: [] as PaidOrderUpdate[], mismatch: [] as string[], failed: [] as number[], sessions: 0, expired: [] as number[], writes: 0 };
  const store: PaymongoStore = {
    async loadOrdersForCheckout(ids) {
      return ids.map(id => ordersById.get(id)).filter((row): row is CheckoutOrderRow => Boolean(row)).map(row => ({ ...row }));
    },
    async attemptsForPayments(paymentIds) {
      return attempts.filter(attempt => paymentIds.includes(attempt.paymentId));
    },
    async attemptsByReference(reference) {
      return attempts.filter(attempt => attempt.referenceNumber === reference);
    },
    async pendingOnlineAutoAttempts() {
      return attempts.filter(attempt => attempt.paymentMethod === "online_auto" && attempt.status === "pending");
    },
    async expireAttempts(ids) {
      calls.writes += 1;
      calls.expired.push(...ids);
      for (const attempt of attempts) if (ids.includes(attempt.id)) attempt.status = "expired";
    },
    async recordSession(input) {
      calls.writes += 1;
      calls.sessions += 1;
      for (const order of input.orders) {
        attempts.push({
          id: attempts.length + 100,
          paymentId: order.paymentId as number,
          attemptNumber: 1 + Math.max(0, ...attempts.filter(a => a.paymentId === order.paymentId).map(a => a.attemptNumber)),
          paymentMethod: "online_auto",
          referenceNumber: input.reference,
          externalId: input.sessionId,
          status: "pending",
          metadata: JSON.stringify({ orderIds: input.orders.map(o => o.orderId).join(","), checkoutUrl: input.checkoutUrl, paymentIntentId: input.paymentIntentId }),
          createdAt: new Date(NOW * 1000),
        });
      }
    },
    async recordWebhookEvent(id) {
      calls.writes += 1;
      if (events.has(id)) return false;
      events.add(id);
      return true;
    },
    async markOrderPaid(update) {
      calls.writes += 1;
      const order = ordersById.get(update.orderId)!;
      if (order.paymentStatus === "paid") return false;
      order.paymentStatus = "paid";
      calls.paid.push(update);
      return true;
    },
    async recordMismatch(input) {
      calls.writes += 1;
      calls.mismatch.push(input.reason);
    },
    async markAttemptFailed(attempt) {
      calls.writes += 1;
      calls.failed.push(attempt.id);
    },
  };
  return { store, calls, ordersById, attempts };
}

function order(id: number, overrides: Partial<CheckoutOrderRow> = {}): CheckoutOrderRow {
  return {
    orderId: id,
    buyerId: 7,
    sellerId: 9,
    cooperativeId: 3,
    status: "submitted",
    paymentMethod: "online_auto",
    paymentStatus: "pending",
    totalCents: 12_500,
    label: "Lantapan Farmers Coop",
    paymentId: 1000 + id,
    paymentStatusRecord: "pending",
    ...overrides,
  };
}

function attempt(id: number, paymentId: number, overrides: Partial<AttemptRow> = {}): AttemptRow {
  return {
    id,
    paymentId,
    attemptNumber: 1,
    paymentMethod: "online_auto",
    referenceNumber: REF,
    externalId: SESSION,
    status: "pending",
    metadata: JSON.stringify({ orderIds: "11", checkoutUrl: "https://checkout.paymongo.com/cs_test_session_1", paymentIntentId: "pi_test_1" }),
    createdAt: new Date(NOW * 1000),
    ...overrides,
  };
}

const paidFixture = readFileSync(new URL("./__fixtures__/paymongo-checkout-paid.json", import.meta.url), "utf8");

function paidEvent(opts: { eventId?: string; amount?: number; session?: string; reference?: string; livemode?: boolean } = {}) {
  const body = JSON.parse(paidFixture);
  body.data.id = opts.eventId ?? "evt_test_paid_1";
  body.data.attributes.livemode = opts.livemode ?? false;
  body.data.attributes.data.id = opts.session ?? SESSION;
  body.data.attributes.data.attributes.reference_number = opts.reference ?? REF;
  body.data.attributes.data.attributes.payments[0].attributes.amount = opts.amount ?? 12_500;
  return JSON.stringify(body);
}

function signed(raw: string, opts: { secret?: string; t?: number; mode?: "te" | "li" } = {}) {
  const t = opts.t ?? NOW;
  const sig = computePaymongoSignature(raw, opts.secret ?? SECRET, t);
  return opts.mode === "li" ? `t=${t},te=,li=${sig}` : `t=${t},te=${sig},li=`;
}

async function deliver(store: PaymongoStore, raw: string, header: string | undefined, extra: { secretKey?: string; nowSeconds?: number } = {}) {
  return handlePaymongoWebhook({
    rawBody: Buffer.from(raw, "utf8"),
    signatureHeader: header,
    webhookSecret: SECRET,
    secretKey: extra.secretKey ?? "sk_test_unit",
    nowSeconds: extra.nowSeconds ?? NOW,
    runInTransaction: work => work(store),
  });
}

// ---------------------------------------------------------------------------------------------
// Signature
// ---------------------------------------------------------------------------------------------

describe("PayMongo webhook signature", () => {
  const raw = paidEvent();

  it("parses the t / te / li header", () => {
    expect(parseSignatureHeader("t=123,te=abc,li=")).toEqual({ t: 123, te: "abc", li: null });
    expect(parseSignatureHeader("te=abc")).toBeNull();
    expect(parseSignatureHeader(undefined)).toBeNull();
  });

  it("accepts a valid te signature for a test-mode event", () => {
    expect(verifyPaymongoSignature({ header: signed(raw), rawBody: raw, secret: SECRET, livemode: false, nowSeconds: NOW })).toEqual({ ok: true });
  });

  it("accepts a valid li signature for a live-mode event and ignores te there", () => {
    expect(verifyPaymongoSignature({ header: signed(raw, { mode: "li" }), rawBody: raw, secret: SECRET, livemode: true, nowSeconds: NOW })).toEqual({ ok: true });
    expect(verifyPaymongoSignature({ header: signed(raw), rawBody: raw, secret: SECRET, livemode: true, nowSeconds: NOW }).ok).toBe(false);
  });

  it("rejects a tampered body, a wrong secret and a stale timestamp", () => {
    const tampered = raw.replace("12500", "1");
    expect(verifyPaymongoSignature({ header: signed(raw), rawBody: tampered, secret: SECRET, livemode: false, nowSeconds: NOW })).toMatchObject({ ok: false, status: 401 });
    expect(verifyPaymongoSignature({ header: signed(raw, { secret: "other" }), rawBody: raw, secret: SECRET, livemode: false, nowSeconds: NOW })).toMatchObject({ ok: false, status: 401 });
    expect(verifyPaymongoSignature({ header: signed(raw, { t: NOW - 301 }), rawBody: raw, secret: SECRET, livemode: false, nowSeconds: NOW })).toMatchObject({ ok: false, status: 401, reason: "stale_timestamp" });
  });

  it.each([
    ["missing header", undefined, 400],
    ["malformed header", "nonsense", 400],
    ["tampered body", "tamper", 401],
    ["wrong secret", "wrong", 401],
    ["stale timestamp", "stale", 401],
  ])("rejects %s with %i and writes nothing", async (_label, kind, status) => {
    const { store, calls } = makeStore({ orders: [order(11)], attempts: [attempt(1, 1011)] });
    const header = kind === undefined ? undefined
      : kind === "nonsense" ? "nonsense"
      : kind === "wrong" ? signed(raw, { secret: "wrong" })
      : kind === "stale" ? signed(raw, { t: NOW - 3600 })
      : signed(raw);
    const body = kind === "tamper" ? raw.replace("12500", "1") : raw;
    const result = await deliver(store, body, header);
    expect(result.status).toBe(status);
    expect(calls.writes).toBe(0);
  });

  it("answers 503 when the webhook secret is not configured", async () => {
    const { store, calls } = makeStore();
    const result = await handlePaymongoWebhook({ rawBody: Buffer.from(raw), signatureHeader: signed(raw), webhookSecret: undefined, secretKey: undefined, runInTransaction: work => work(store) });
    expect(result.status).toBe(503);
    expect(calls.writes).toBe(0);
  });

  it("rejects test-mode events when the server runs with a live key", async () => {
    const { store, calls } = makeStore({ orders: [order(11)], attempts: [attempt(1, 1011)] });
    const result = await deliver(store, raw, signed(raw), { secretKey: "sk_live_x" });
    expect(result.status).toBe(400);
    expect(result.body.outcome).toBe("test_event_in_live_mode");
    expect(calls.writes).toBe(0);
  });
});

// ---------------------------------------------------------------------------------------------
// Paid / failed processing
// ---------------------------------------------------------------------------------------------

describe("PayMongo webhook processing", () => {
  it("marks the order paid once, and treats a redelivery as a duplicate", async () => {
    const { store, calls, ordersById } = makeStore({ orders: [order(11)], attempts: [attempt(1, 1011)] });
    const raw = paidEvent();
    const first = await deliver(store, raw, signed(raw));
    expect(first).toEqual({ status: 200, body: { received: true, outcome: "paid" } });
    expect(ordersById.get(11)?.paymentStatus).toBe("paid");
    expect(calls.paid).toHaveLength(1);
    expect(calls.paid[0]).toMatchObject({ orderId: 11, paymentId: 1011, attemptId: 1, paymongoPaymentId: "pay_test_fixture_1", sessionId: SESSION, livemode: false });
    const second = await deliver(store, raw, signed(raw));
    expect(second.body.outcome).toBe("duplicate");
    expect(calls.paid).toHaveLength(1);
  });

  it("a new event id for an already-paid order changes nothing", async () => {
    const { store, calls } = makeStore({ orders: [order(11, { paymentStatus: "paid" })], attempts: [attempt(1, 1011)] });
    const raw = paidEvent({ eventId: "evt_other" });
    const result = await deliver(store, raw, signed(raw));
    expect(result.body.outcome).toBe("already_paid");
    expect(calls.paid).toHaveLength(0);
    const odd = paidEvent({ eventId: "evt_late_wrong_amount", amount: 1 });
    expect((await deliver(store, odd, signed(odd))).body.outcome).toBe("already_paid");
    expect(calls.mismatch).toHaveLength(0);
  });

  it("pays every order of a multi-seller checkout when the total matches", async () => {
    const meta = JSON.stringify({ orderIds: "11,12", checkoutUrl: "https://checkout.paymongo.com/x", paymentIntentId: "pi_1" });
    const { store, calls } = makeStore({
      orders: [order(11), order(12, { totalCents: 7_500, sellerId: 10 })],
      attempts: [attempt(1, 1011, { metadata: meta }), attempt(2, 1012, { metadata: meta })],
    });
    const raw = paidEvent({ amount: 20_000 });
    const result = await deliver(store, raw, signed(raw));
    expect(result.body.outcome).toBe("paid");
    expect(calls.paid.map(update => update.orderId)).toEqual([11, 12]);
  });

  it("does not mark paid when the amount differs, and records the mismatch", async () => {
    const { store, calls, ordersById } = makeStore({ orders: [order(11)], attempts: [attempt(1, 1011)] });
    const raw = paidEvent({ amount: 100 });
    const result = await deliver(store, raw, signed(raw));
    expect(result.status).toBe(200);
    expect(result.body.outcome).toBe("amount_mismatch");
    expect(calls.mismatch).toEqual(["amount_mismatch"]);
    expect(calls.paid).toHaveLength(0);
    expect(ordersById.get(11)?.paymentStatus).toBe("pending");
  });

  it("does not mark paid when the session id doesn't match the stored attempt", async () => {
    const { store, calls } = makeStore({ orders: [order(11)], attempts: [attempt(1, 1011)] });
    const raw = paidEvent({ session: "cs_someone_else" });
    const result = await deliver(store, raw, signed(raw));
    expect(result.body.outcome).toBe("session_id_mismatch");
    expect(calls.paid).toHaveLength(0);
  });

  it("ignores an unknown reference and irrelevant event types with 200", async () => {
    const { store, calls } = makeStore({ orders: [order(11)], attempts: [attempt(1, 1011)] });
    const unknown = paidEvent({ reference: "00000000-0000-4000-8000-000000000000", eventId: "evt_u" });
    expect((await deliver(store, unknown, signed(unknown))).body.outcome).toBe("ignored_unknown_reference");
    const other = JSON.stringify({ data: { id: "evt_src", attributes: { type: "source.chargeable", livemode: false, data: {} } } });
    expect((await deliver(store, other, signed(other))).body.outcome).toBe("ignored_event_type");
    expect(calls.paid).toHaveLength(0);
  });

  it("payment.failed marks the matching attempt failed without touching the order", async () => {
    const { store, calls, ordersById } = makeStore({ orders: [order(11)], attempts: [attempt(1, 1011)] });
    const raw = JSON.stringify({ data: { id: "evt_fail", attributes: { type: "payment.failed", livemode: false, data: { id: "pay_f", attributes: { payment_intent_id: "pi_test_1", status: "failed", failed_message: "Declined" } } } } });
    const result = await deliver(store, raw, signed(raw));
    expect(result.body.outcome).toBe("failed_recorded");
    expect(calls.failed).toEqual([1]);
    expect(ordersById.get(11)?.paymentStatus).toBe("pending");
  });

  it("a processing error propagates so the route answers 500 and PayMongo retries", async () => {
    const { store } = makeStore({ orders: [order(11)], attempts: [attempt(1, 1011)] });
    store.markOrderPaid = async () => { throw new Error("db down"); };
    const raw = paidEvent();
    await expect(deliver(store, raw, signed(raw))).rejects.toThrow("db down");
  });
});

// ---------------------------------------------------------------------------------------------
// startPaymongoCheckout
// ---------------------------------------------------------------------------------------------

function okFetch() {
  return vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({
    data: { id: "cs_new_1", attributes: { checkout_url: "https://checkout.paymongo.com/cs_new_1", livemode: false, payment_intent: { id: "pi_new_1" } } },
  }), { status: 200, headers: { "content-type": "application/json" } }));
}

const base = { buyerId: 7, secretKey: "sk_test_unit", appUrl: "https://agricoop.example", now: new Date(NOW * 1000), newReference: () => REF };

describe("startPaymongoCheckout", () => {
  it("creates one QR Ph session for all orders and records it", async () => {
    const { store, calls } = makeStore({ orders: [order(11), order(12, { totalCents: 7_500, label: "Juan Dela Cruz" })] });
    const fetchImpl = okFetch();
    const result = await startPaymongoCheckout(store, { ...base, orderIds: [11, 12], fetchImpl });
    expect(result).toEqual({ checkoutUrl: "https://checkout.paymongo.com/cs_new_1", reference: REF, reused: false });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://api.paymongo.com/v1/checkout_sessions");
    expect((init?.headers as Record<string, string>).authorization).toBe(`Basic ${Buffer.from("sk_test_unit:").toString("base64")}`);
    const body = JSON.parse(String(init?.body)).data.attributes;
    expect(body.payment_method_types).toEqual(["qrph"]);
    expect(body.line_items).toEqual([
      { name: "AgriCoop Order #11 – Lantapan Farmers Coop", amount: 12_500, currency: "PHP", quantity: 1 },
      { name: "AgriCoop Order #12 – Juan Dela Cruz", amount: 7_500, currency: "PHP", quantity: 1 },
    ]);
    expect(body.success_url).toBe(`https://agricoop.example/payment/return?ref=${REF}`);
    expect(body.cancel_url).toBe(`https://agricoop.example/payment/return?ref=${REF}&cancelled=1`);
    expect(body.reference_number).toBe(REF);
    expect(body.metadata).toEqual({ orderIds: "11,12", buyerId: "7" });
    expect(body.send_email_receipt).toBe(false);
    expect(body.show_line_items).toBe(true);
    expect(calls.sessions).toBe(1);
  });

  it.each([
    ["another buyer's order", order(11, { buyerId: 99 }), "FORBIDDEN"],
    ["a cash order", order(11, { paymentMethod: "cash_pickup" }), "BAD_REQUEST"],
    ["a paid order", order(11, { paymentStatus: "paid" }), "CONFLICT"],
    ["a cancelled order", order(11, { status: "cancelled" }), "CONFLICT"],
    ["an order without a payment record", order(11, { paymentId: null }), "CONFLICT"],
  ])("rejects %s without calling PayMongo", async (_label, row, code) => {
    const { store, calls } = makeStore({ orders: [row] });
    const fetchImpl = okFetch();
    await expect(startPaymongoCheckout(store, { ...base, orderIds: [11], fetchImpl })).rejects.toMatchObject({ code });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(calls.writes).toBe(0);
  });

  it("rejects a missing order, and refuses to run without a key or app URL", async () => {
    const { store } = makeStore({ orders: [order(11)] });
    await expect(startPaymongoCheckout(store, { ...base, orderIds: [11, 404], fetchImpl: okFetch() })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(startPaymongoCheckout(store, { ...base, secretKey: undefined, orderIds: [11], fetchImpl: okFetch() })).rejects.toMatchObject({ code: "NOT_CONFIGURED" });
    await expect(startPaymongoCheckout(store, { ...base, secretKey: "pk_test_public", orderIds: [11], fetchImpl: okFetch() })).rejects.toMatchObject({ code: "NOT_CONFIGURED" });
    await expect(startPaymongoCheckout(store, { ...base, appUrl: "", orderIds: [11], fetchImpl: okFetch() })).rejects.toMatchObject({ code: "NOT_CONFIGURED" });
  });

  it("reuses an open session for the same orders instead of creating another", async () => {
    const { store, calls } = makeStore({ orders: [order(11)], attempts: [attempt(1, 1011)] });
    const fetchImpl = okFetch();
    const result = await startPaymongoCheckout(store, { ...base, orderIds: [11], fetchImpl, now: new Date(NOW * 1000 + 60_000) });
    expect(result).toEqual({ checkoutUrl: "https://checkout.paymongo.com/cs_test_session_1", reference: REF, reused: true });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(calls.writes).toBe(0);
  });

  it("starts a new session (and expires the old attempt) once the open one is too old", async () => {
    const { store, calls } = makeStore({ orders: [order(11)], attempts: [attempt(1, 1011)] });
    const fetchImpl = okFetch();
    const result = await startPaymongoCheckout(store, { ...base, orderIds: [11], fetchImpl, newReference: () => "11111111-2222-4333-8444-555555555555", now: new Date(NOW * 1000 + SESSION_REUSE_WINDOW_MS + 1) });
    expect(result.reused).toBe(false);
    expect(calls.expired).toEqual([1]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("does not reuse a session that covered a different set of orders", async () => {
    const { store } = makeStore({ orders: [order(11), order(12)], attempts: [attempt(1, 1011)] });
    const result = await startPaymongoCheckout(store, { ...base, orderIds: [11, 12], fetchImpl: okFetch() });
    expect(result.reused).toBe(false);
  });

  it("turns a timeout and a PayMongo rejection into friendly errors", async () => {
    const { store } = makeStore({ orders: [order(11)] });
    const hanging = vi.fn((_url: string, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })));
    }));
    const { createPaymongoCheckoutSession } = await import("./paymongo");
    await expect(createPaymongoCheckoutSession({ secretKey: "sk_test_x", body: buildCheckoutSessionBody({ orders: [{ orderId: 1, totalCents: 100, label: "x" }], reference: REF, appUrl: "https://a.example", buyerId: 1 }), fetchImpl: hanging, timeoutMs: 5 }))
      .rejects.toMatchObject({ code: "TIMEOUT" });
    const unauthorized = vi.fn(async () => new Response(JSON.stringify({ errors: [{ code: "authentication_failed" }] }), { status: 401 }));
    const error = await startPaymongoCheckout(store, { ...base, orderIds: [11], fetchImpl: unauthorized }).catch(e => e);
    expect(error).toBeInstanceOf(PaymongoError);
    expect(error.code).toBe("NOT_CONFIGURED");
    expect(error.message).not.toMatch(/sk_|authentication_failed/);
  });
});

describe("paymongoApiBase", () => {
  it("only lets a local mock override the API, never in production or on Vercel", async () => {
    const { paymongoApiBase } = await import("./paymongo");
    const local = "http://127.0.0.1:4599/v1";
    const app = "http://localhost:3100";
    expect(paymongoApiBase({ PAYMONGO_API_BASE: local, APP_URL: app } as NodeJS.ProcessEnv)).toBe(local);
    expect(paymongoApiBase({ PAYMONGO_API_BASE: local, APP_URL: "https://agricoop.example" } as NodeJS.ProcessEnv)).toBe("https://api.paymongo.com/v1");
    expect(paymongoApiBase({ PAYMONGO_API_BASE: local } as NodeJS.ProcessEnv)).toBe("https://api.paymongo.com/v1");
    expect(paymongoApiBase({ PAYMONGO_API_BASE: local, APP_URL: app, VERCEL: "1" } as NodeJS.ProcessEnv)).toBe("https://api.paymongo.com/v1");
    expect(paymongoApiBase({ PAYMONGO_API_BASE: "https://evil.example/v1", APP_URL: app } as NodeJS.ProcessEnv)).toBe("https://api.paymongo.com/v1");
  });
});

describe("paymongoStatusForBuyer", () => {
  it("reports pending, paid and hides other buyers' checkouts", async () => {
    const { store, ordersById } = makeStore({ orders: [order(11)], attempts: [attempt(1, 1011)] });
    expect(await paymongoStatusForBuyer(store, REF, 7)).toEqual({ status: "pending", orderIds: [11] });
    expect(await paymongoStatusForBuyer(store, REF, 8)).toEqual({ status: "not_found", orderIds: [] });
    ordersById.get(11)!.paymentStatus = "paid";
    expect(await paymongoStatusForBuyer(store, REF, 7)).toEqual({ status: "paid", orderIds: [11] });
    expect((await paymongoStatusForBuyer(store, "00000000-0000-4000-8000-000000000000", 7)).status).toBe("not_found");
  });
});

// ---------------------------------------------------------------------------------------------
// Availability matrix
// ---------------------------------------------------------------------------------------------

describe("online_auto availability", () => {
  const system = (overrides: Partial<SystemPaymentAvailability> = {}): SystemPaymentAvailability => ({
    cashPickupEnabled: true, cashDeliveryEnabled: true, onlineEnabled: false, onlineAccountReady: false, paymongoReady: false, ...overrides,
  });
  const both = { allowsPickup: true, allowsDelivery: true };

  it.each([
    [false, true, false],
    [true, true, true],
    [true, false, false],
  ])("paymongoReady=%s, listing online enabled=%s → offered=%s", (ready, listingOnline, offered) => {
    const methods = methodsForListings([{ ...both, onlinePaymentEnabled: listingOnline }], system({ paymongoReady: ready }));
    expect(methods.includes("online_auto")).toBe(offered);
  });

  it("is off by default and when the key is missing", () => {
    expect(methodsForListings([both], system())).not.toContain("online_auto");
    expect(methodsForListings([both], true)).not.toContain("online_auto");
    expect(isPaymongoKeyConfigured({} as NodeJS.ProcessEnv)).toBe(false);
    expect(isPaymongoKeyConfigured({ PAYMONGO_SECRET_KEY: "pk_test_public" } as NodeJS.ProcessEnv)).toBe(false);
    expect(isPaymongoKeyConfigured({ PAYMONGO_SECRET_KEY: "sk_test_abc" } as NodeJS.ProcessEnv)).toBe(true);
  });

  it("works for pickup and delivery and has its own label and helper", () => {
    expect(paymentMethodsForFulfillment(["online_auto"], "pickup")).toEqual(["online_auto"]);
    expect(paymentMethodsForFulfillment(["online_auto"], "delivery")).toEqual(["online_auto"]);
    expect(normalizePaymentMethodInput("online_auto")).toBe("online_auto");
    expect(paymentMethodLabel("online_auto")).toBe("Pay Online (instant)");
    expect(PAYMENT_METHOD_HELPERS.online_auto).toMatch(/QR Ph/);
  });

  it("explains why it's unavailable", () => {
    expect(paymentMethodAvailability("online_auto", [both], system()).reason).toMatch(/not available/);
    expect(paymentMethodAvailability("online_auto", [{ ...both, onlinePaymentEnabled: false }], system({ paymongoReady: true })).reason).toMatch(/disabled/);
    expect(paymentMethodAvailability("online_auto", [both], system({ paymongoReady: true }))).toEqual({ available: true, reason: null });
  });

  it("does not change the existing manual-QR rule", () => {
    expect(methodsForListings([both], system({ onlineEnabled: true, onlineAccountReady: true }))).toEqual(["cash_pickup", "cash_delivery", "online"]);
  });
});
