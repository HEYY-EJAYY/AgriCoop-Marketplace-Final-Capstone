import express from "express";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerConversationStreamRoute } from "./conversationStream";
import { registerPaymongoWebhookRoute } from "./paymongoWebhook";
import { registerSeoRoutes } from "./seo";
import { registerProductPageRoute } from "./productPage";
import { getHealthStatus } from "../health";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { systemRouter } from "./systemRouter";
import { plainErrorHandler } from "./errorPage";
import { MAX_IMAGE_UPLOAD_REQUEST_BODY_BYTES } from "../../shared/productOptions";

type CreateAppOptions = {
  restoreVercelFunctionPath?: boolean;
};

export function createApp(options: CreateAppOptions = {}) {
  const app = express();

  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  // Restore the original path first so the PayMongo webhook (raw body, before JSON) matches.
  if (options.restoreVercelFunctionPath) {
    app.use((req, _res, next) => {
      const requestUrl = new URL(req.url, "http://localhost");
      const path = requestUrl.searchParams.get("__vercel_path");
      if (path !== null) {
        requestUrl.searchParams.delete("__vercel_path");
        req.url = `/api/${path.replace(/^\/+/, "")}${requestUrl.search}`;
      }
      next();
    });
  }
  registerPaymongoWebhookRoute(app);
  app.use(express.json({ limit: MAX_IMAGE_UPLOAD_REQUEST_BODY_BYTES }));
  app.use(express.urlencoded({ limit: MAX_IMAGE_UPLOAD_REQUEST_BODY_BYTES, extended: true }));

  app.get("/api/health", async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const health = await getHealthStatus();
    res.status(health.status === "ok" ? 200 : 503).json(health);
  });
  // CSP violation reports (report-only first, then enforced): log a compact line for Vercel logs.
  app.post("/api/csp-report", express.json({ type: ["application/csp-report", "application/reports+json", "application/json"], limit: "16kb" }), (req, res) => {
    const body = req.body?.["csp-report"] ?? (Array.isArray(req.body) ? req.body[0]?.body : req.body) ?? {};
    console.warn("[csp]", JSON.stringify({ directive: body["violated-directive"] ?? body.effectiveDirective, blocked: String(body["blocked-uri"] ?? body.blockedURL ?? "").slice(0, 200), page: String(body["document-uri"] ?? body.documentURL ?? "").slice(0, 200) }));
    res.status(204).end();
  });
  registerConversationStreamRoute(app);
  registerSeoRoutes(app);
  registerProductPageRoute(app);

  app.use("/api/trpc", (req, res, next) => {
    const path = req.originalUrl || req.url || "";
    const isGet = req.method === "GET" || req.method === "HEAD";
    const isPublicMarketplace = isGet
      && /marketplace\.(list|categories|byId)/.test(path)
      && !/(auth\.|account\.|orders\.|payments\.|admin\.|cooperative)/.test(path);
    if (isPublicMarketplace) {
      res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=120");
    } else {
      res.setHeader("Cache-Control", "private, no-store");
    }
    next();
  });

  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    }),
  );
  app.use(
    "/api/system",
    createExpressMiddleware({
      router: systemRouter,
      createContext,
    }),
  );

  app.use(plainErrorHandler);

  return app;
}
