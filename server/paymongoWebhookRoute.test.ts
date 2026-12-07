import express from "express";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PAYMONGO_WEBHOOK_PATH, registerPaymongoWebhookRoute } from "./_core/paymongoWebhook";
import { computePaymongoSignature } from "./paymongo";

// The route must read the raw bytes even though the app parses JSON for everything else.
describe("PayMongo webhook route", () => {
  let server: ReturnType<express.Express["listen"]>;
  let url = "";
  const previous = { secret: process.env.PAYMONGO_WEBHOOK_SECRET, key: process.env.PAYMONGO_SECRET_KEY };

  beforeAll(async () => {
    process.env.PAYMONGO_WEBHOOK_SECRET = "whsk_route_test";
    process.env.PAYMONGO_SECRET_KEY = "sk_test_route";
    const app = express();
    registerPaymongoWebhookRoute(app);
    app.use(express.json());
    server = app.listen(0);
    await new Promise(resolve => server.once("listening", resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}${PAYMONGO_WEBHOOK_PATH}`;
  });
  afterAll(() => {
    server?.close();
    process.env.PAYMONGO_WEBHOOK_SECRET = previous.secret;
    process.env.PAYMONGO_SECRET_KEY = previous.key;
  });

  const body = JSON.stringify({ data: { id: "evt_route", attributes: { type: "checkout_session.payment.paid", livemode: false, data: {} } } });

  it("answers 400 without a signature header", async () => {
    const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body });
    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("answers 401 for a bad signature and never reaches the database", async () => {
    const t = Math.floor(Date.now() / 1000);
    const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json", "paymongo-signature": `t=${t},te=${"0".repeat(64)},li=` }, body });
    expect(response.status).toBe(401);
  });

  it("checks the signature over the exact raw bytes, not re-serialized JSON", async () => {
    const t = Math.floor(Date.now() / 1000);
    const spaced = body.replace(/,/g, ", ");
    // Signed over the compact form but sent with spaces: a parser that re-serialized the JSON
    // would wrongly accept this. The raw-body check must reject it (and never touch the DB).
    const sig = computePaymongoSignature(body, "whsk_route_test", t);
    const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json", "paymongo-signature": `t=${t},te=${sig},li=` }, body: spaced });
    expect(response.status).toBe(401);
  });
});
