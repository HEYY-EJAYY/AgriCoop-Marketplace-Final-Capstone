#!/usr/bin/env node
/**
 * Send a SIGNED test-mode PayMongo webhook to an AgriCoop server, exactly as PayMongo would.
 * There is no server bypass: the server verifies the HMAC with PAYMONGO_WEBHOOK_SECRET, so this
 * only works when you hold that secret. Signatures go in `te=` (test mode) and the event has
 * livemode:false, so a server running with an sk_live_ key rejects it.
 *
 *   node scripts/paymongo-simulate.mjs --reference <uuid> --event paid|failed [--url http://localhost:3000]
 *        [--env-file .env.local] [--session cs_...] [--amount <centavos>]
 *
 * Secret: PAYMONGO_WEBHOOK_SECRET from the environment (or the --env-file). Never printed.
 * Session id / amount / payment intent: looked up read-only from DATABASE_URL by reference,
 * unless --session and --amount are given.
 */
import { createHmac, randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    if (!key.startsWith("--")) continue;
    const next = argv[i + 1];
    out[key.slice(2)] = next && !next.startsWith("--") ? (i++, next) : "true";
  }
  return out;
}

function loadEnvFile(path) {
  if (!path || !existsSync(path)) return {};
  const env = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
  return env;
}

const a = args(process.argv.slice(2));
const fileEnv = loadEnvFile(a["env-file"] ? join(process.cwd(), a["env-file"]) : join(root, ".env.local"));
const env = (name) => process.env[name] || fileEnv[name] || "";

const reference = a.reference;
const event = a.event;
const baseUrl = (a.url || env("APP_URL") || "http://localhost:3000").replace(/\/+$/, "");
if (!/^[0-9a-f-]{36}$/i.test(reference || "") || !["paid", "failed"].includes(event)) {
  console.error("Usage: node scripts/paymongo-simulate.mjs --reference <uuid> --event paid|failed [--url <base>] [--env-file <file>]");
  process.exit(2);
}
const secret = env("PAYMONGO_WEBHOOK_SECRET");
if (!secret) {
  console.error("PAYMONGO_WEBHOOK_SECRET is not set (environment or env file). Nothing sent.");
  process.exit(2);
}

let sessionId = a.session || "";
let amount = a.amount ? Number(a.amount) : NaN;
let paymentIntentId = "";
if (!sessionId || !Number.isInteger(amount)) {
  const databaseUrl = env("DATABASE_URL");
  if (!databaseUrl) {
    console.error("Give --session and --amount, or set DATABASE_URL so the attempt can be looked up.");
    process.exit(2);
  }
  const postgres = (await import("postgres")).default;
  const sql = postgres(databaseUrl, { max: 1, prepare: false, connect_timeout: 15 });
  try {
    const rows = await sql`
      select a."externalId", a.metadata, o."totalCents"
      from agricoop_app."paymentAttempts" a
      join agricoop_app.payments p on p.id = a."paymentId"
      join agricoop_app.orders o on o.id = p."orderId"
      where a."referenceNumber" = ${reference} and a."paymentMethod" = 'online_auto'`;
    if (!rows.length) {
      console.error("No online_auto attempt has that reference.");
      process.exit(1);
    }
    sessionId ||= rows[0].externalId;
    if (!Number.isInteger(amount)) amount = rows.reduce((sum, row) => sum + Number(row.totalCents), 0);
    try { paymentIntentId = JSON.parse(rows[0].metadata || "{}").paymentIntentId || ""; } catch { paymentIntentId = ""; }
  } finally {
    await sql.end({ timeout: 5 });
  }
}

const now = Math.floor(Date.now() / 1000);
const eventId = `evt_sim_${randomBytes(8).toString("hex")}`;
const payId = `pay_sim_${randomBytes(8).toString("hex")}`;
let body;
if (event === "paid") {
  body = JSON.parse(readFileSync(join(root, "server", "__fixtures__", "paymongo-checkout-paid.json"), "utf8"));
  body.data.id = eventId;
  body.data.attributes.livemode = false;
  body.data.attributes.created_at = now;
  const session = body.data.attributes.data;
  session.id = sessionId;
  session.attributes.reference_number = reference;
  session.attributes.payments[0].id = payId;
  session.attributes.payments[0].attributes.amount = amount;
  session.attributes.payments[0].attributes.net_amount = amount;
  session.attributes.payments[0].attributes.paid_at = now;
  session.attributes.line_items = [{ amount, currency: "PHP", name: "Simulated", quantity: 1, images: [], description: null }];
  session.attributes.success_url = `${baseUrl}/payment/return?ref=${reference}`;
  session.attributes.metadata = {};
  if (paymentIntentId) {
    session.attributes.payment_intent.id = paymentIntentId;
    session.attributes.payments[0].attributes.payment_intent_id = paymentIntentId;
  }
} else {
  body = {
    data: {
      id: eventId,
      type: "event",
      attributes: {
        type: "payment.failed",
        livemode: false,
        created_at: now,
        data: {
          id: payId,
          type: "payment",
          attributes: {
            amount: Number.isInteger(amount) ? amount : 0,
            currency: "PHP",
            status: "failed",
            failed_code: "simulated_failure",
            failed_message: "Simulated failure (paymongo-simulate.mjs)",
            payment_intent_id: paymentIntentId || null,
            metadata: { reference_number: reference },
          },
        },
      },
    },
  };
}

const raw = JSON.stringify(body);
const signature = createHmac("sha256", secret).update(`${now}.${raw}`).digest("hex");
const response = await fetch(`${baseUrl}/api/webhooks/paymongo`, {
  method: "POST",
  headers: { "content-type": "application/json", "paymongo-signature": `t=${now},te=${signature},li=` },
  body: raw,
});
const text = await response.text();
console.log(`${event} → ${baseUrl}/api/webhooks/paymongo : HTTP ${response.status} ${text.slice(0, 200)}`);
process.exit(response.ok ? 0 : 1);
