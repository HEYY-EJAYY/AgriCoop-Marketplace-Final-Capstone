import express, { type Express } from "express";
import { withServiceDatabaseScope } from "../db";
import { createDrizzlePaymongoStore, handlePaymongoWebhook } from "../paymongo";

export const PAYMONGO_WEBHOOK_PATH = "/api/webhooks/paymongo";

/**
 * Must be registered BEFORE express.json(): the signature covers the exact raw bytes.
 * No user session: the request is trusted only after the HMAC check in handlePaymongoWebhook.
 */
export function registerPaymongoWebhookRoute(app: Express) {
  app.post(
    PAYMONGO_WEBHOOK_PATH,
    express.raw({ type: "application/json", limit: "256kb" }),
    async (req, res) => {
      res.setHeader("Cache-Control", "no-store");
      try {
        const result = await handlePaymongoWebhook({
          rawBody: Buffer.isBuffer(req.body) ? req.body : undefined,
          signatureHeader: req.headers["paymongo-signature"],
          webhookSecret: process.env.PAYMONGO_WEBHOOK_SECRET?.trim() || undefined,
          secretKey: process.env.PAYMONGO_SECRET_KEY?.trim() || undefined,
          runInTransaction: work => withServiceDatabaseScope(tx => work(createDrizzlePaymongoStore(tx))),
        });
        if (result.status !== 200) console.warn("[paymongo] webhook rejected", { status: result.status, outcome: result.body.outcome });
        else console.info("[paymongo] webhook", { outcome: result.body.outcome });
        res.status(result.status).json(result.body);
      } catch (error) {
        // 500 makes PayMongo retry; the idempotency row rolled back with the transaction.
        console.error("[paymongo] webhook failed", error instanceof Error ? error.name : "UnknownError");
        res.status(500).json({ received: false, outcome: "error" });
      }
    },
  );
}
