#!/usr/bin/env node
/**
 * Manage the PayMongo webhook that points at AgriCoop.
 *
 *   node scripts/paymongo-webhook.mjs list
 *   node scripts/paymongo-webhook.mjs create --url https://<app>/api/webhooks/paymongo --secret-file <path>
 *   node scripts/paymongo-webhook.mjs disable --id hook_...
 *
 * Needs PAYMONGO_SECRET_KEY in the environment (never printed). `create` writes the new
 * webhook signing secret (whsk_...) to --secret-file and never prints it; move it into the
 * PAYMONGO_WEBHOOK_SECRET variable (Vercel → Production only) and delete the file.
 */
import { writeFileSync } from "node:fs";

const API = "https://api.paymongo.com/v1";
const EVENTS = ["checkout_session.payment.paid", "payment.failed"];

const [command, ...rest] = process.argv.slice(2);
const opts = {};
for (let i = 0; i < rest.length; i++) {
  if (rest[i].startsWith("--")) opts[rest[i].slice(2)] = rest[i + 1] && !rest[i + 1].startsWith("--") ? rest[++i] : "true";
}
const key = (process.env.PAYMONGO_SECRET_KEY || "").trim();
if (!/^sk_(test|live)_/.test(key)) {
  console.error("Set PAYMONGO_SECRET_KEY (sk_test_... or sk_live_...) in the environment first.");
  process.exit(2);
}
const auth = `Basic ${Buffer.from(`${key}:`).toString("base64")}`;

async function call(method, path, body) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { accept: "application/json", "content-type": "application/json", authorization: auth },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await response.json().catch(() => null);
  if (!response.ok) {
    const codes = (json?.errors ?? []).map(e => `${e.code}: ${e.detail}`).join("; ");
    throw new Error(`PayMongo ${method} ${path} → HTTP ${response.status} ${codes}`.slice(0, 400));
  }
  return json;
}

const show = hook => console.log(`${hook.id}  ${hook.attributes.status.padEnd(8)}  ${hook.attributes.livemode ? "live" : "test"}  ${hook.attributes.url}  [${hook.attributes.events.join(", ")}]`);

try {
  if (command === "list") {
    const json = await call("GET", "/webhooks");
    if (!json.data.length) console.log("No webhooks.");
    json.data.forEach(show);
  } else if (command === "create") {
    if (!/^https:\/\/.+\/api\/webhooks\/paymongo$/.test(opts.url || "")) throw new Error("--url must be https://<host>/api/webhooks/paymongo");
    if (!opts["secret-file"]) throw new Error("--secret-file <path> is required (the signing secret is written there, never printed)");
    const existing = (await call("GET", "/webhooks")).data.filter(hook => hook.attributes.url === opts.url && hook.attributes.status === "enabled");
    if (existing.length) {
      existing.forEach(show);
      throw new Error("An enabled webhook already points at this URL. Disable it first if you need a new secret.");
    }
    const json = await call("POST", "/webhooks", { data: { attributes: { url: opts.url, events: EVENTS } } });
    writeFileSync(opts["secret-file"], json.data.attributes.secret_key, { encoding: "utf8", mode: 0o600 });
    show(json.data);
    console.log(`Signing secret written to ${opts["secret-file"]} (not shown). Put it in PAYMONGO_WEBHOOK_SECRET, then delete the file.`);
  } else if (command === "disable") {
    if (!/^hook_/.test(opts.id || "")) throw new Error("--id hook_... is required");
    show((await call("POST", `/webhooks/${opts.id}/disable`)).data);
  } else {
    console.error("Usage: list | create --url <url> --secret-file <path> | disable --id <hook_id>");
    process.exit(2);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
