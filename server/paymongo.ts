/**
 * Automatic PayMongo QR Ph payment ("online_auto").
 *
 * Flow: the buyer places orders → startPaymongoCheckout creates ONE PayMongo Checkout Session
 * for those orders (QR Ph only) → the buyer pays in their bank/e-wallet app → PayMongo calls
 * POST /api/webhooks/paymongo → the signed `checkout_session.payment.paid` event marks the
 * orders paid. Nothing in the browser can mark an order paid.
 *
 * The decision logic here talks to a small `PaymongoStore` interface so it can be tested
 * without a database; `createDrizzlePaymongoStore` is the real implementation.
 */
import crypto from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import {
  cooperatives,
  notifications,
  orderEvents,
  orderHistory,
  orders,
  paymentAttempts,
  paymentEvents,
  paymentWebhookEvents,
  payments,
  transactions,
  users,
} from "../drizzle/pg-schema";
import { isPaymentSettled } from "../shared/paymentMethods";

export const PAYMONGO_API_BASE = "https://api.paymongo.com/v1";

const LOOPBACK_HTTP = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/;

/**
 * Local QA only: point at a mock PayMongo. Honoured only off Vercel, when the app itself runs
 * on a loopback http APP_URL and the override is loopback too; anywhere else the real API is used.
 */
export function paymongoApiBase(env: NodeJS.ProcessEnv = process.env): string {
  const override = env.PAYMONGO_API_BASE?.trim();
  if (override && !env.VERCEL && LOOPBACK_HTTP.test(env.APP_URL?.trim() ?? "") && LOOPBACK_HTTP.test(override)) {
    return override.replace(/\/+$/, "");
  }
  return PAYMONGO_API_BASE;
}
export const PAYMONGO_TIMEOUT_MS = 15_000;
export const WEBHOOK_TOLERANCE_SECONDS = 5 * 60;
/** An unpaid session younger than this is handed back instead of creating a new one. */
export const SESSION_REUSE_WINDOW_MS = 30 * 60 * 1000;
export const ONLINE_AUTO = "online_auto";

// ---------------------------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------------------------

export type PaymongoErrorCode =
  | "NOT_CONFIGURED"
  | "BAD_REQUEST"
  | "FORBIDDEN"
  | "CONFLICT"
  | "PROVIDER_ERROR"
  | "TIMEOUT";

/** `message` is always safe to show to the buyer. */
export class PaymongoError extends Error {
  constructor(public readonly code: PaymongoErrorCode, message: string) {
    super(message);
    this.name = "PaymongoError";
  }
}

// ---------------------------------------------------------------------------------------------
// Webhook signature
// ---------------------------------------------------------------------------------------------

export type SignatureParts = { t: number; te: string | null; li: string | null };

/** `Paymongo-Signature: t=<unix seconds>,te=<test hmac>,li=<live hmac>` */
export function parseSignatureHeader(header: string | string[] | undefined | null): SignatureParts | null {
  const value = Array.isArray(header) ? header[0] : header;
  if (!value || typeof value !== "string") return null;
  const parts = new Map<string, string>();
  for (const piece of value.split(",")) {
    const index = piece.indexOf("=");
    if (index <= 0) continue;
    parts.set(piece.slice(0, index).trim(), piece.slice(index + 1).trim());
  }
  const t = Number(parts.get("t"));
  if (!Number.isInteger(t) || t <= 0) return null;
  return { t, te: parts.get("te") || null, li: parts.get("li") || null };
}

export function computePaymongoSignature(rawBody: Buffer | string, secret: string, timestamp: number): string {
  return crypto.createHmac("sha256", secret)
    .update(`${timestamp}.`)
    .update(typeof rawBody === "string" ? Buffer.from(rawBody, "utf8") : rawBody)
    .digest("hex");
}

function timingSafeHexEqual(expectedHex: string, receivedHex: string): boolean {
  if (!/^[0-9a-f]+$/i.test(receivedHex)) return false;
  const expected = Buffer.from(expectedHex, "hex");
  const received = Buffer.from(receivedHex, "hex");
  if (expected.length !== received.length) return false;
  return crypto.timingSafeEqual(expected, received);
}

export type SignatureCheck = { ok: true } | { ok: false; status: 400 | 401; reason: string };

export function verifyPaymongoSignature(input: {
  header: string | string[] | undefined | null;
  rawBody: Buffer | string;
  secret: string;
  livemode: boolean;
  nowSeconds?: number;
}): SignatureCheck {
  const parts = parseSignatureHeader(input.header);
  if (!parts) return { ok: false, status: 400, reason: "missing_or_malformed_signature" };
  const now = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (Math.abs(now - parts.t) > WEBHOOK_TOLERANCE_SECONDS) {
    return { ok: false, status: 401, reason: "stale_timestamp" };
  }
  const received = input.livemode ? parts.li : parts.te;
  if (!received) return { ok: false, status: 401, reason: "signature_missing_for_mode" };
  const expected = computePaymongoSignature(input.rawBody, input.secret, parts.t);
  if (!timingSafeHexEqual(expected, received)) return { ok: false, status: 401, reason: "signature_mismatch" };
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------------------------

/* eslint-disable @typescript-eslint/no-explicit-any */
export type PaymongoEvent = {
  id: string;
  type: string;
  livemode: boolean;
  resource: any;
};

export function parsePaymongoEvent(rawBody: Buffer | string): PaymongoEvent | null {
  let body: any;
  try {
    body = JSON.parse(typeof rawBody === "string" ? rawBody : rawBody.toString("utf8"));
  } catch {
    return null;
  }
  const data = body?.data;
  const attributes = data?.attributes;
  if (!data || typeof data.id !== "string" || !attributes || typeof attributes.type !== "string") return null;
  return {
    id: data.id,
    type: attributes.type,
    livemode: attributes.livemode === true,
    resource: attributes.data ?? null,
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

// ---------------------------------------------------------------------------------------------
// Store interface (implemented with Drizzle below, and in memory by the tests)
// ---------------------------------------------------------------------------------------------

export type AttemptRow = {
  id: number;
  paymentId: number;
  attemptNumber: number;
  paymentMethod: string;
  referenceNumber: string | null;
  externalId: string | null;
  status: string;
  metadata: string | null;
  createdAt: Date;
};

export type CheckoutOrderRow = {
  orderId: number;
  buyerId: number | null;
  sellerId: number | null;
  cooperativeId: number | null;
  status: string;
  paymentMethod: string | null;
  paymentStatus: string | null;
  totalCents: number;
  /** Cooperative name, else seller name. */
  label: string;
  paymentId: number | null;
  paymentStatusRecord: string | null;
};

export type PaidOrderUpdate = {
  orderId: number;
  paymentId: number;
  attemptId: number;
  fromPaymentStatus: string | null;
  fromPaymentRecordStatus: string | null;
  orderStatus: string;
  buyerId: number | null;
  sellerId: number | null;
  cooperativeId: number | null;
  totalCents: number;
  paymongoPaymentId: string;
  sessionId: string;
  livemode: boolean;
  paidAt: Date;
};

export interface PaymongoStore {
  /** Locks and returns the orders with their payment record, in the given order. */
  loadOrdersForCheckout(orderIds: number[]): Promise<CheckoutOrderRow[]>;
  attemptsForPayments(paymentIds: number[]): Promise<AttemptRow[]>;
  attemptsByReference(reference: string): Promise<AttemptRow[]>;
  pendingOnlineAutoAttempts(): Promise<AttemptRow[]>;
  expireAttempts(attemptIds: number[], reason: string): Promise<void>;
  recordSession(input: {
    orders: CheckoutOrderRow[];
    sessionId: string;
    reference: string;
    checkoutUrl: string;
    paymentIntentId: string | null;
    buyerId: number;
    livemode: boolean;
  }): Promise<void>;
  /** true when the event id is new (first delivery). */
  recordWebhookEvent(eventId: string, type: string): Promise<boolean>;
  markOrderPaid(update: PaidOrderUpdate): Promise<boolean>;
  recordMismatch(input: {
    orders: CheckoutOrderRow[];
    sessionId: string;
    reference: string;
    expectedCents: number;
    paidCents: number;
    reason: string;
  }): Promise<void>;
  markAttemptFailed(attempt: AttemptRow, reason: string, paymongoPaymentId: string | null): Promise<void>;
}

// ---------------------------------------------------------------------------------------------
// Checkout session
// ---------------------------------------------------------------------------------------------

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export function checkoutLineItemName(orderId: number, label: string): string {
  return `AgriCoop Order #${orderId} – ${label}`.slice(0, 255);
}

export function buildCheckoutSessionBody(input: {
  orders: Array<{ orderId: number; totalCents: number; label: string }>;
  reference: string;
  appUrl: string;
  buyerId: number;
}) {
  const base = input.appUrl.replace(/\/+$/, "");
  const returnUrl = `${base}/payment/return?ref=${encodeURIComponent(input.reference)}`;
  const ids = input.orders.map(order => order.orderId);
  return {
    data: {
      attributes: {
        line_items: input.orders.map(order => ({
          name: checkoutLineItemName(order.orderId, order.label),
          amount: order.totalCents,
          currency: "PHP",
          quantity: 1,
        })),
        payment_method_types: ["qrph"],
        success_url: returnUrl,
        cancel_url: `${returnUrl}&cancelled=1`,
        reference_number: input.reference,
        description: ids.length === 1 ? `AgriCoop order #${ids[0]}` : `AgriCoop orders #${ids.join(", #")}`,
        metadata: { orderIds: ids.join(","), buyerId: String(input.buyerId) },
        send_email_receipt: false,
        show_line_items: true,
        show_description: true,
      },
    },
  };
}

export function paymongoAuthHeader(secretKey: string): string {
  return `Basic ${Buffer.from(`${secretKey}:`).toString("base64")}`;
}

export async function createPaymongoCheckoutSession(input: {
  secretKey: string;
  body: ReturnType<typeof buildCheckoutSessionBody>;
  fetchImpl?: FetchLike;
  timeoutMs?: number;
}): Promise<{ id: string; checkoutUrl: string; paymentIntentId: string | null; livemode: boolean }> {
  const fetchImpl = input.fetchImpl ?? (globalThis.fetch as FetchLike);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs ?? PAYMONGO_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetchImpl(`${paymongoApiBase()}/checkout_sessions`, {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        authorization: paymongoAuthHeader(input.secretKey),
      },
      body: JSON.stringify(input.body),
      signal: controller.signal,
    });
  } catch (error) {
    if ((error as { name?: string })?.name === "AbortError") {
      throw new PaymongoError("TIMEOUT", "PayMongo didn't respond in time. Your order is saved. Open it and tap Pay now to try again.");
    }
    throw new PaymongoError("PROVIDER_ERROR", "We couldn't reach PayMongo. Your order is saved. Open it and tap Pay now to try again.");
  } finally {
    clearTimeout(timer);
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let json: any = null;
  try {
    json = await response.json();
  } catch {
    json = null;
  }
  if (!response.ok) {
    const detail = Array.isArray(json?.errors) ? json.errors.map((e: { code?: string }) => e?.code).filter(Boolean).join(",") : "";
    console.error("[paymongo] checkout session rejected", { status: response.status, codes: detail.slice(0, 120) });
    if (response.status === 401 || response.status === 403) {
      throw new PaymongoError("NOT_CONFIGURED", "Online payment isn't set up correctly. Choose another payment method or contact the cooperative.");
    }
    throw new PaymongoError("PROVIDER_ERROR", "PayMongo couldn't start this payment. Your order is saved. Try Pay now again, or contact the cooperative.");
  }
  const id = json?.data?.id;
  const checkoutUrl = json?.data?.attributes?.checkout_url;
  if (typeof id !== "string" || typeof checkoutUrl !== "string" || !/^https:\/\//.test(checkoutUrl)) {
    throw new PaymongoError("PROVIDER_ERROR", "PayMongo returned an unexpected response. Your order is saved. Try Pay now again.");
  }
  const paymentIntentId = json?.data?.attributes?.payment_intent?.id;
  return {
    id,
    checkoutUrl,
    paymentIntentId: typeof paymentIntentId === "string" ? paymentIntentId : null,
    livemode: json?.data?.attributes?.livemode === true,
  };
}

function parseMetadata(text: string | null): Record<string, unknown> {
  if (!text) return {};
  try {
    const value = JSON.parse(text);
    return value && typeof value === "object" ? value as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

/** An open session that covers exactly these orders and is still fresh, or null. */
export function findReusableSession(
  ordersForCheckout: CheckoutOrderRow[],
  attempts: AttemptRow[],
  now: Date,
): { checkoutUrl: string; reference: string } | null {
  const wanted = ordersForCheckout.map(order => order.orderId).sort((a, b) => a - b).join(",");
  const open = attempts.filter(attempt => attempt.paymentMethod === ONLINE_AUTO && attempt.status === "pending");
  if (!open.length) return null;
  const latestByPayment = new Map<number, AttemptRow>();
  for (const attempt of open) {
    const current = latestByPayment.get(attempt.paymentId);
    if (!current || attempt.attemptNumber > current.attemptNumber) latestByPayment.set(attempt.paymentId, attempt);
  }
  const latest = ordersForCheckout.map(order => (order.paymentId === null ? undefined : latestByPayment.get(order.paymentId)));
  if (latest.some(attempt => !attempt)) return null;
  const first = latest[0] as AttemptRow;
  if (!first.externalId || !first.referenceNumber) return null;
  if (!latest.every(attempt => attempt!.externalId === first.externalId && attempt!.referenceNumber === first.referenceNumber)) return null;
  if (now.getTime() - first.createdAt.getTime() > SESSION_REUSE_WINDOW_MS) return null;
  const meta = parseMetadata(first.metadata);
  const sessionOrders = String(meta.orderIds ?? "").split(",").map(Number).filter(Number.isInteger).sort((a, b) => a - b).join(",");
  if (sessionOrders !== wanted || typeof meta.checkoutUrl !== "string") return null;
  return { checkoutUrl: meta.checkoutUrl, reference: first.referenceNumber };
}

export async function startPaymongoCheckout(
  store: PaymongoStore,
  input: {
    buyerId: number;
    orderIds: number[];
    secretKey: string | undefined;
    appUrl: string | undefined;
    fetchImpl?: FetchLike;
    now?: Date;
    newReference?: () => string;
  },
): Promise<{ checkoutUrl: string; reference: string; reused: boolean }> {
  const secretKey = input.secretKey?.trim();
  if (!secretKey || !/^sk_(test|live)_/.test(secretKey)) {
    throw new PaymongoError("NOT_CONFIGURED", "Instant online payment isn't available right now.");
  }
  const appUrl = input.appUrl?.trim();
  if (!appUrl || !/^https?:\/\//.test(appUrl)) {
    throw new PaymongoError("NOT_CONFIGURED", "Instant online payment isn't available right now.");
  }
  const orderIds = Array.from(new Set(input.orderIds));
  if (!orderIds.length || orderIds.length > 20) {
    throw new PaymongoError("BAD_REQUEST", "Choose between 1 and 20 orders to pay.");
  }
  const rows = await store.loadOrdersForCheckout(orderIds);
  if (rows.length !== orderIds.length) throw new PaymongoError("FORBIDDEN", "One of these orders could not be found.");
  for (const row of rows) {
    if (row.buyerId !== input.buyerId) throw new PaymongoError("FORBIDDEN", "You can only pay for your own orders.");
    if (row.paymentMethod !== ONLINE_AUTO) {
      throw new PaymongoError("BAD_REQUEST", `Order #${row.orderId} doesn't use Pay Online (instant).`);
    }
    if (isPaymentSettled(row.paymentStatus)) throw new PaymongoError("CONFLICT", `Order #${row.orderId} is already paid.`);
    if (row.paymentStatus !== "pending" || row.status === "cancelled" || row.status === "completed") {
      throw new PaymongoError("CONFLICT", `Order #${row.orderId} can't be paid online any more.`);
    }
    if (row.paymentId === null) throw new PaymongoError("CONFLICT", `Order #${row.orderId} has no payment record yet.`);
    if (!Number.isInteger(row.totalCents) || row.totalCents <= 0) {
      throw new PaymongoError("BAD_REQUEST", `Order #${row.orderId} has no amount to pay.`);
    }
  }
  const now = input.now ?? new Date();
  const attempts = await store.attemptsForPayments(rows.map(row => row.paymentId as number));
  const reusable = findReusableSession(rows, attempts, now);
  if (reusable) return { ...reusable, reused: true };

  const stale = attempts.filter(attempt => attempt.paymentMethod === ONLINE_AUTO && attempt.status === "pending");
  if (stale.length) await store.expireAttempts(stale.map(attempt => attempt.id), "superseded_by_new_session");

  const reference = (input.newReference ?? crypto.randomUUID)();
  const session = await createPaymongoCheckoutSession({
    secretKey,
    fetchImpl: input.fetchImpl,
    body: buildCheckoutSessionBody({
      orders: rows.map(row => ({ orderId: row.orderId, totalCents: row.totalCents, label: row.label })),
      reference,
      appUrl,
      buyerId: input.buyerId,
    }),
  });
  await store.recordSession({
    orders: rows,
    sessionId: session.id,
    reference,
    checkoutUrl: session.checkoutUrl,
    paymentIntentId: session.paymentIntentId,
    buyerId: input.buyerId,
    livemode: session.livemode,
  });
  return { checkoutUrl: session.checkoutUrl, reference, reused: false };
}

// ---------------------------------------------------------------------------------------------
// Webhook
// ---------------------------------------------------------------------------------------------

export type WebhookResult = { status: number; body: { received: boolean; outcome: string } };

/* eslint-disable @typescript-eslint/no-explicit-any */
async function applyCheckoutPaid(store: PaymongoStore, event: PaymongoEvent, now: Date): Promise<string> {
  const session = event.resource;
  const sessionId: unknown = session?.id;
  const reference: unknown = session?.attributes?.reference_number;
  if (typeof sessionId !== "string" || typeof reference !== "string") return "ignored_no_reference";
  const attempts = (await store.attemptsByReference(reference)).filter(attempt => attempt.paymentMethod === ONLINE_AUTO);
  if (!attempts.length) return "ignored_unknown_reference";
  const metaOrderIds = parseMetadata(attempts[0].metadata).orderIds;
  const orderIds = String(metaOrderIds ?? "").split(",").map(Number).filter(id => Number.isInteger(id) && id > 0);
  const rows = await store.loadOrdersForCheckout(orderIds);
  const attemptByPayment = new Map(attempts.map(attempt => [attempt.paymentId, attempt]));
  const covered = rows.filter(row => row.paymentId !== null && attemptByPayment.has(row.paymentId));

  const paidPayments: any[] = Array.isArray(session?.attributes?.payments)
    ? session.attributes.payments.filter((payment: any) => payment?.attributes?.status === "paid")
    : [];
  const paidCents = paidPayments.reduce((sum, payment) => sum + (Number(payment?.attributes?.amount) || 0), 0);
  const currencyOk = paidPayments.every(payment => (payment?.attributes?.currency ?? "PHP") === "PHP");
  const paymongoPaymentId = typeof paidPayments[0]?.id === "string" ? paidPayments[0].id : null;
  const expectedCents = covered.reduce((sum, row) => sum + row.totalCents, 0);
  const sessionMatches = attempts.every(attempt => attempt.externalId === sessionId);

  // A late or replayed event for orders that are already paid changes nothing.
  if (covered.length > 0 && covered.length === orderIds.length && covered.every(row => isPaymentSettled(row.paymentStatus))) {
    return "already_paid";
  }
  let mismatch: string | null = null;
  if (!sessionMatches) mismatch = "session_id_mismatch";
  else if (covered.length !== orderIds.length || covered.length === 0) mismatch = "orders_not_linked";
  else if (!paymongoPaymentId) mismatch = "no_paid_payment";
  else if (!currencyOk) mismatch = "currency_mismatch";
  else if (paidCents !== expectedCents) mismatch = "amount_mismatch";
  if (mismatch) {
    await store.recordMismatch({ orders: covered.length ? covered : rows, sessionId, reference, expectedCents, paidCents, reason: mismatch });
    return mismatch;
  }

  let changed = 0;
  for (const row of covered) {
    if (isPaymentSettled(row.paymentStatus)) continue;
    const attempt = attemptByPayment.get(row.paymentId as number)!;
    const updated = await store.markOrderPaid({
      orderId: row.orderId,
      paymentId: row.paymentId as number,
      attemptId: attempt.id,
      fromPaymentStatus: row.paymentStatus,
      fromPaymentRecordStatus: row.paymentStatusRecord,
      orderStatus: row.status,
      buyerId: row.buyerId,
      sellerId: row.sellerId,
      cooperativeId: row.cooperativeId,
      totalCents: row.totalCents,
      paymongoPaymentId: paymongoPaymentId as string,
      sessionId,
      livemode: event.livemode,
      paidAt: now,
    });
    if (updated) changed += 1;
  }
  return changed > 0 ? "paid" : "already_paid";
}

async function applyPaymentFailed(store: PaymongoStore, event: PaymongoEvent): Promise<string> {
  const payment = event.resource;
  const intentId: unknown = payment?.attributes?.payment_intent_id;
  const reference: unknown = payment?.attributes?.metadata?.reference_number;
  const pending = await store.pendingOnlineAutoAttempts();
  const matches = pending.filter(attempt => {
    const meta = parseMetadata(attempt.metadata);
    return (typeof intentId === "string" && meta.paymentIntentId === intentId)
      || (typeof reference === "string" && attempt.referenceNumber === reference);
  });
  if (!matches.length) return "ignored_unknown_payment";
  const reason = String(payment?.attributes?.failed_message ?? payment?.attributes?.failed_code ?? "payment_failed").slice(0, 300);
  for (const attempt of matches) {
    await store.markAttemptFailed(attempt, reason, typeof payment?.id === "string" ? payment.id : null);
  }
  return "failed_recorded";
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export async function handlePaymongoWebhook(input: {
  rawBody: Buffer | string | undefined;
  signatureHeader: string | string[] | undefined;
  webhookSecret: string | undefined;
  secretKey: string | undefined;
  runInTransaction: <T>(work: (store: PaymongoStore) => Promise<T>) => Promise<T>;
  nowSeconds?: number;
}): Promise<WebhookResult> {
  const reject = (status: number, outcome: string): WebhookResult => ({ status, body: { received: false, outcome } });
  if (!input.webhookSecret) return reject(503, "not_configured");
  if (!input.signatureHeader) return reject(400, "missing_signature");
  const rawBody = input.rawBody;
  if (!rawBody || (typeof rawBody !== "string" && !Buffer.isBuffer(rawBody)) || rawBody.length === 0) {
    return reject(400, "empty_body");
  }
  const event = parsePaymongoEvent(rawBody);
  if (!event) return reject(400, "malformed_event");
  if (input.secretKey?.startsWith("sk_live_") && !event.livemode) return reject(400, "test_event_in_live_mode");
  const signature = verifyPaymongoSignature({
    header: input.signatureHeader,
    rawBody,
    secret: input.webhookSecret,
    livemode: event.livemode,
    nowSeconds: input.nowSeconds,
  });
  if (!signature.ok) return reject(signature.status, signature.reason);

  const now = new Date((input.nowSeconds ?? Math.floor(Date.now() / 1000)) * 1000);
  const outcome = await input.runInTransaction(async store => {
    const first = await store.recordWebhookEvent(event.id, event.type);
    if (!first) return "duplicate";
    if (event.type === "checkout_session.payment.paid") return applyCheckoutPaid(store, event, now);
    if (event.type === "payment.failed") return applyPaymentFailed(store, event);
    return "ignored_event_type";
  });
  return { status: 200, body: { received: true, outcome } };
}

// ---------------------------------------------------------------------------------------------
// Status for the return page
// ---------------------------------------------------------------------------------------------

export type PaymongoStatus = "paid" | "pending" | "failed" | "expired" | "not_found";

export async function paymongoStatusForBuyer(
  store: PaymongoStore,
  reference: string,
  buyerId: number,
): Promise<{ status: PaymongoStatus; orderIds: number[] }> {
  const attempts = (await store.attemptsByReference(reference)).filter(attempt => attempt.paymentMethod === ONLINE_AUTO);
  if (!attempts.length) return { status: "not_found", orderIds: [] };
  const orderIds = String(parseMetadata(attempts[0].metadata).orderIds ?? "").split(",").map(Number).filter(id => Number.isInteger(id) && id > 0);
  const rows = await store.loadOrdersForCheckout(orderIds);
  if (!rows.length || rows.some(row => row.buyerId !== buyerId)) return { status: "not_found", orderIds: [] };
  if (rows.every(row => isPaymentSettled(row.paymentStatus))) return { status: "paid", orderIds };
  if (attempts.some(attempt => attempt.status === "failed")) return { status: "failed", orderIds };
  if (attempts.every(attempt => attempt.status === "expired")) return { status: "expired", orderIds };
  return { status: "pending", orderIds };
}

// ---------------------------------------------------------------------------------------------
// Drizzle store
// ---------------------------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Tx = any;

async function notifyUser(tx: Tx, input: { userId: number; type: string; title: string; content: string; orderId: number }) {
  await tx.insert(notifications).values({
    userId: input.userId,
    type: input.type,
    title: input.title.slice(0, 255),
    content: input.content,
    link: `/orders/${input.orderId}`,
    relatedEntityId: input.orderId,
    relatedEntityType: "order",
  });
}

async function officersFor(tx: Tx, cooperativeId: number | null): Promise<number[]> {
  const rows: Array<{ id: number; role: string; cooperativeId: number | null; approvalStatus: string | null; deletedAt: Date | null }> =
    await tx.select({
      id: users.id,
      role: users.role,
      cooperativeId: users.cooperativeId,
      approvalStatus: users.approvalStatus,
      deletedAt: users.deletedAt,
    }).from(users).where(inArray(users.role, ["admin", "superadmin"]));
  return rows.filter(officer => officer.approvalStatus === "approved" && officer.deletedAt === null
    && (officer.role === "superadmin" || (cooperativeId !== null && officer.cooperativeId === cooperativeId)))
    .map(officer => officer.id);
}

function toAttemptRow(row: Record<string, unknown>): AttemptRow {
  return {
    id: row.id as number,
    paymentId: row.paymentId as number,
    attemptNumber: row.attemptNumber as number,
    paymentMethod: row.paymentMethod as string,
    referenceNumber: (row.referenceNumber as string | null) ?? null,
    externalId: (row.externalId as string | null) ?? null,
    status: row.status as string,
    metadata: (row.metadata as string | null) ?? null,
    createdAt: row.createdAt as Date,
  };
}

/** Must run with a role that bypasses RLS (connection role, or withSystemPaymentRead). */
export function createDrizzlePaymongoStore(tx: Tx): PaymongoStore {
  return {
    async loadOrdersForCheckout(orderIds) {
      if (!orderIds.length) return [];
      const locked = await tx.select({ id: orders.id }).from(orders).where(inArray(orders.id, orderIds)).orderBy(orders.id).for("update");
      if (!locked.length) return [];
      const rows = await tx.select({
        orderId: orders.id,
        buyerId: orders.buyerId,
        sellerId: orders.sellerId,
        cooperativeId: orders.cooperativeId,
        status: orders.status,
        paymentMethod: orders.paymentMethod,
        paymentStatus: orders.paymentStatus,
        totalCents: orders.totalCents,
        cooperativeName: cooperatives.name,
        sellerName: users.name,
        paymentId: payments.id,
        paymentStatusRecord: payments.status,
      }).from(orders)
        .leftJoin(cooperatives, eq(cooperatives.id, orders.cooperativeId))
        .leftJoin(users, eq(users.id, orders.sellerId))
        .leftJoin(payments, eq(payments.orderId, orders.id))
        .where(inArray(orders.id, orderIds));
      const byId = new Map<number, CheckoutOrderRow>(rows.map((row: Record<string, unknown>) => [row.orderId as number, {
        orderId: row.orderId as number,
        buyerId: (row.buyerId as number | null) ?? null,
        sellerId: (row.sellerId as number | null) ?? null,
        cooperativeId: (row.cooperativeId as number | null) ?? null,
        status: String(row.status),
        paymentMethod: (row.paymentMethod as string | null) ?? null,
        paymentStatus: (row.paymentStatus as string | null) ?? null,
        totalCents: Number(row.totalCents),
        label: String(row.cooperativeName || row.sellerName || "AgriCoop seller"),
        paymentId: (row.paymentId as number | null) ?? null,
        paymentStatusRecord: (row.paymentStatusRecord as string | null) ?? null,
      }]));
      return orderIds.map(id => byId.get(id)).filter((row): row is CheckoutOrderRow => Boolean(row));
    },
    async attemptsForPayments(paymentIds) {
      if (!paymentIds.length) return [];
      const rows = await tx.select().from(paymentAttempts).where(inArray(paymentAttempts.paymentId, paymentIds)).orderBy(desc(paymentAttempts.attemptNumber));
      return rows.map(toAttemptRow);
    },
    async attemptsByReference(reference) {
      const rows = await tx.select().from(paymentAttempts).where(eq(paymentAttempts.referenceNumber, reference));
      return rows.map(toAttemptRow);
    },
    async pendingOnlineAutoAttempts() {
      const rows = await tx.select().from(paymentAttempts).where(and(
        eq(paymentAttempts.paymentMethod, ONLINE_AUTO),
        eq(paymentAttempts.status, "pending"),
      )).orderBy(desc(paymentAttempts.id)).limit(500);
      return rows.map(toAttemptRow);
    },
    async expireAttempts(attemptIds, reason) {
      if (!attemptIds.length) return;
      await tx.update(paymentAttempts).set({ status: "expired", rejectionReason: reason, updatedAt: new Date() })
        .where(and(inArray(paymentAttempts.id, attemptIds), eq(paymentAttempts.status, "pending")));
    },
    async recordSession(input) {
      const paymentIds = input.orders.map(order => order.paymentId as number);
      const existing = await tx.select({ paymentId: paymentAttempts.paymentId, attemptNumber: paymentAttempts.attemptNumber })
        .from(paymentAttempts).where(inArray(paymentAttempts.paymentId, paymentIds));
      const maxByPayment = new Map<number, number>();
      for (const row of existing as Array<{ paymentId: number; attemptNumber: number }>) {
        maxByPayment.set(row.paymentId, Math.max(maxByPayment.get(row.paymentId) ?? 0, row.attemptNumber));
      }
      const metadata = JSON.stringify({
        orderIds: input.orders.map(order => order.orderId).join(","),
        buyerId: input.buyerId,
        checkoutUrl: input.checkoutUrl,
        paymentIntentId: input.paymentIntentId,
        livemode: input.livemode,
      });
      for (const order of input.orders) {
        const paymentId = order.paymentId as number;
        await tx.insert(paymentAttempts).values({
          paymentId,
          attemptNumber: (maxByPayment.get(paymentId) ?? 0) + 1,
          paymentMethod: ONLINE_AUTO,
          referenceNumber: input.reference,
          externalId: input.sessionId,
          status: "pending",
          metadata,
        });
        await tx.insert(paymentEvents).values({
          paymentId,
          actorUserId: input.buyerId,
          eventType: "paymongo_session_created",
          fromStatus: order.paymentStatusRecord,
          toStatus: order.paymentStatusRecord,
          reason: null,
          metadata: JSON.stringify({ sessionId: input.sessionId, reference: input.reference, orderId: order.orderId, amountCents: order.totalCents, livemode: input.livemode }),
        });
      }
    },
    async recordWebhookEvent(eventId, type) {
      const inserted = await tx.insert(paymentWebhookEvents).values({ id: eventId.slice(0, 200), type: type.slice(0, 80) })
        .onConflictDoNothing().returning({ id: paymentWebhookEvents.id });
      return inserted.length === 1;
    },
    async markOrderPaid(update) {
      const orderUpdate = await tx.update(orders).set({ paymentStatus: "paid" })
        .where(and(eq(orders.id, update.orderId), inArray(orders.paymentStatus, ["pending", "failed", "expired"])))
        .returning({ id: orders.id });
      if (orderUpdate.length !== 1) return false;
      await tx.update(transactions).set({ status: "paid" }).where(eq(transactions.orderId, update.orderId));
      await tx.update(payments).set({
        status: "verified",
        paidAt: update.paidAt,
        verifiedAt: update.paidAt,
        verifiedByUserId: null,
        paymentReference: update.paymongoPaymentId,
      }).where(eq(payments.id, update.paymentId));
      await tx.update(paymentAttempts).set({ status: "approved", updatedAt: update.paidAt })
        .where(eq(paymentAttempts.id, update.attemptId));
      await tx.insert(paymentEvents).values({
        paymentId: update.paymentId,
        actorUserId: null,
        eventType: "paymongo_paid",
        fromStatus: update.fromPaymentRecordStatus,
        toStatus: "verified",
        reason: "PayMongo QR Ph payment confirmed by signed webhook.",
        metadata: JSON.stringify({ sessionId: update.sessionId, paymongoPaymentId: update.paymongoPaymentId, amountCents: update.totalCents, livemode: update.livemode }),
      });
      await tx.insert(orderEvents).values({
        orderId: update.orderId,
        actorUserId: null,
        action: "payment_received_online",
        fromStatus: update.orderStatus,
        toStatus: update.orderStatus,
        note: `Paid online with QR Ph (PayMongo ${update.paymongoPaymentId}).`,
      });
      await tx.insert(orderHistory).values({
        orderId: update.orderId,
        actorUserId: null,
        eventType: "payment_status",
        fromValue: update.fromPaymentStatus,
        toValue: "paid",
        note: `Paid online with QR Ph. PayMongo reference ${update.paymongoPaymentId}.`,
      });
      const cancelled = update.orderStatus === "cancelled";
      if (update.buyerId !== null) {
        await notifyUser(tx, {
          userId: update.buyerId,
          type: "payment_proof_verified",
          title: "Payment received",
          content: cancelled
            ? `We received your online payment for order #${update.orderId}, which was already cancelled. A cooperative officer will refund you.`
            : `Your online payment for order #${update.orderId} was received. The seller can now prepare your order.`,
          orderId: update.orderId,
        });
      }
      if (update.sellerId !== null && !cancelled) {
        await notifyUser(tx, {
          userId: update.sellerId,
          type: "order_status_updated",
          title: "Payment confirmed",
          content: `Order #${update.orderId} was paid online. Continue fulfillment.`,
          orderId: update.orderId,
        });
      }
      for (const officerId of await officersFor(tx, update.cooperativeId)) {
        await notifyUser(tx, {
          userId: officerId,
          type: "order_status_updated",
          title: cancelled ? `Refund needed: order #${update.orderId}` : `Online payment received: order #${update.orderId}`,
          content: cancelled
            ? `Order #${update.orderId} was cancelled before PayMongo confirmed payment. Refund it in the PayMongo dashboard, then record the refund.`
            : `PayMongo confirmed the QR Ph payment for order #${update.orderId}.`,
          orderId: update.orderId,
        });
      }
      return true;
    },
    async recordMismatch(input) {
      console.error("[paymongo] payment not applied", { reason: input.reason, expectedCents: input.expectedCents, paidCents: input.paidCents });
      for (const order of input.orders) {
        if (order.paymentId !== null) {
          await tx.insert(paymentEvents).values({
            paymentId: order.paymentId,
            actorUserId: null,
            eventType: "paymongo_amount_mismatch",
            fromStatus: order.paymentStatusRecord,
            toStatus: order.paymentStatusRecord,
            reason: input.reason,
            metadata: JSON.stringify({ sessionId: input.sessionId, reference: input.reference, expectedCents: input.expectedCents, paidCents: input.paidCents }),
          });
        }
        for (const officerId of await officersFor(tx, order.cooperativeId)) {
          await notifyUser(tx, {
            userId: officerId,
            type: "order_status_updated",
            title: `Check online payment: order #${order.orderId}`,
            content: `PayMongo reported a payment for order #${order.orderId} that doesn't match the order (${input.reason.replace(/_/g, " ")}). It was not marked paid. Check the PayMongo dashboard.`,
            orderId: order.orderId,
          });
        }
      }
    },
    async markAttemptFailed(attempt, reason, paymongoPaymentId) {
      await tx.update(paymentAttempts).set({ status: "failed", rejectionReason: reason, updatedAt: new Date() })
        .where(and(eq(paymentAttempts.id, attempt.id), eq(paymentAttempts.status, "pending")));
      await tx.insert(paymentEvents).values({
        paymentId: attempt.paymentId,
        actorUserId: null,
        eventType: "paymongo_payment_failed",
        fromStatus: null,
        toStatus: null,
        reason,
        metadata: JSON.stringify({ sessionId: attempt.externalId, reference: attempt.referenceNumber, paymongoPaymentId }),
      });
    },
  };
}
