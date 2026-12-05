import type { ErrorRequestHandler } from "express";

/** Server-side "500" page: plain language, styled like the site, no stack traces. */
export const SERVER_ERROR_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Something went wrong | AgriCoop</title>
<style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f8f5ee;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#173a2a;padding:16px;box-sizing:border-box}
main{max-width:32rem;width:100%;background:#fffdf8;border:1px solid #e2e9dd;border-radius:24px;padding:32px;text-align:center;box-shadow:0 10px 30px rgba(31,90,60,.08)}
p.k{margin:0;font-size:12px;font-weight:700;letter-spacing:.18em;text-transform:uppercase;color:#a34838}
h1{margin:8px 0 0;font-size:28px;color:#254f37}
p{line-height:1.6;color:#5a6d5f;font-size:14px}
a{display:inline-block;margin-top:16px;padding:12px 20px;border-radius:999px;background:#1f5a3c;color:#fffdf8;text-decoration:none;font-weight:700}
</style></head>
<body><main><p class="k">Error 500</p><h1>Something went wrong</h1>
<p>AgriCoop couldn't finish this request. Please try again in a few minutes. If it keeps happening, contact AgriCoop support.</p>
<a href="/marketplace">Back to marketplace</a></main></body></html>`;

export const plainErrorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = typeof (error as { status?: unknown })?.status === "number" && (error as { status: number }).status >= 400 && (error as { status: number }).status < 600
    ? (error as { status: number }).status
    : 500;
  console.error("[http]", { path: req.path, status, name: (error as Error)?.name, message: String((error as Error)?.message ?? "").slice(0, 200) });
  res.setHeader("Cache-Control", "no-store");
  if (req.path.startsWith("/api/")) {
    const message = status === 413
      ? "That file or request is too large."
      : status >= 500 ? "Something went wrong on our side. Please try again." : "That request couldn't be processed.";
    res.status(status).json({ error: { message } });
    return;
  }
  res.status(status).type("html").send(SERVER_ERROR_HTML);
};
