import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { passwordProblem, PASSWORD_HINT } from "../shared/passwordPolicy";
import { USER_FACING_VALIDATION_ERROR, validationMessage } from "../shared/userFacingErrors";
import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from "../shared/const";
import { listAuditTrail, ORDER_AUDIT_ACTIONS } from "./auditTrail";
import { plainErrorHandler } from "./_core/errorPage";
import { publicRegistrationInputSchema } from "./routers";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("password rule (8+ chars, a letter and a number)", () => {
  it("accepts and rejects the right passwords", () => {
    expect(passwordProblem("abcd1234")).toBeNull();
    expect(passwordProblem("abc123")).toMatch(/at least 8/);
    expect(passwordProblem("abcdefgh")).toMatch(/letter and one number/);
    expect(passwordProblem("12345678")).toMatch(/letter and one number/);
    expect(passwordProblem("a1".repeat(65))).toMatch(/at most 128/);
  });

  it("is enforced by the server's sign-up schema with the plain message", () => {
    const base = { email: "x@example.test", name: "New Buyer", role: "buyer" as const, privacyConsent: true as const };
    const weak = publicRegistrationInputSchema.safeParse({ ...base, password: "password" });
    expect(weak.success).toBe(false);
    expect(weak.error?.issues[0].message).toBe("Include at least one letter and one number in your password.");
    expect(publicRegistrationInputSchema.safeParse({ ...base, password: "harvest2026" }).success).toBe(true);
  });

  it("is used by the sign-up, reset and profile forms", () => {
    const auth = read("../client/src/pages/Auth.tsx");
    expect(auth).toContain("const signUpProblem = passwordProblem(password);");
    expect(auth).toContain("const resetProblem = passwordProblem(newPassword);");
    expect(auth).toContain("{PASSWORD_HINT}");
    expect(auth).not.toMatch(/minLength=\{6\}/);
    const profile = read("../client/src/pages/Profile.tsx");
    expect(profile).toContain("const profileProblem = passwordProblem(password);");
    expect(PASSWORD_HINT).toMatch(/8 characters/);
  });
});

describe("plain-language errors", () => {
  it("auth messages carry no codes", () => {
    expect(UNAUTHED_ERR_MSG).not.toMatch(/\d{4,}|\(/);
    expect(NOT_ADMIN_ERR_MSG).not.toMatch(/\d{4,}|\(/);
  });

  it("shows our own validation messages and replaces zod's technical wording", () => {
    expect(validationMessage([{ code: "custom", message: "Please agree to the privacy notice to create an account." }])).toBe("Please agree to the privacy notice to create an account.");
    expect(validationMessage([{ code: "too_small", message: "Too small: expected string to have >=2 characters" }])).toBe(USER_FACING_VALIDATION_ERROR);
    expect(validationMessage([{ code: "invalid_type", message: "Invalid input: expected number, received string" }])).toBe(USER_FACING_VALIDATION_ERROR);
    expect(validationMessage(undefined)).toBe(USER_FACING_VALIDATION_ERROR);
  });

  it("the tRPC formatter handles validation errors and never returns stack traces", () => {
    const trpc = read("./_core/trpc.ts");
    expect(trpc).toContain('if (error.code === "BAD_REQUEST" && zodIssues?.name === "ZodError")');
    expect(trpc).toContain("message: validationMessage(zodIssues.issues)");
    expect(trpc.match(/stack: undefined/g)?.length).toBe(2);
  });

  it("the Express error handler answers in plain language (JSON for /api, HTML page otherwise)", () => {
    const make = () => { const res: any = { headersSent: false, headers: {} as Record<string, string> }; res.setHeader = (k: string, v: string) => { res.headers[k] = v; }; res.status = vi.fn(() => res); res.json = vi.fn(() => res); res.type = vi.fn(() => res); res.send = vi.fn(() => res); return res; };
    vi.spyOn(console, "error").mockImplementation(() => {});
    const api = make();
    plainErrorHandler(Object.assign(new Error("db exploded at line 42"), {}), { path: "/api/upload" } as any, api, vi.fn());
    expect(api.status).toHaveBeenCalledWith(500);
    expect(api.json).toHaveBeenCalledWith({ error: { message: "Something went wrong on our side. Please try again." } });
    const big = make();
    plainErrorHandler(Object.assign(new Error("request entity too large"), { status: 413 }), { path: "/api/trpc/x" } as any, big, vi.fn());
    expect(big.json).toHaveBeenCalledWith({ error: { message: "That file or request is too large." } });
    const page = make();
    plainErrorHandler(new Error("boom"), { path: "/orders/1" } as any, page, vi.fn());
    const html = page.send.mock.calls[0][0] as string;
    expect(html).toContain("<h1>Something went wrong</h1>");
    expect(html).toContain('href="/marketplace">Back to marketplace');
    expect(html).not.toContain("boom");
    expect(read("./_core/app.ts")).toContain("app.use(plainErrorHandler);");
    expect(read("./_core/index.ts")).toContain("app.use(plainErrorHandler);");
  });
});

describe("404 and error pages", () => {
  it("404 has an h1 and a Back to marketplace link", () => {
    const page = read("../client/src/pages/NotFound.tsx");
    expect(page).toContain(">Page not found</h1>");
    expect(page).toMatch(/href="\/marketplace"[\s\S]*Back to marketplace/);
  });
  it("the app error page has an h1, Try again and Back to marketplace, and shows stack only in dev", () => {
    const page = read("../client/src/components/ErrorBoundary.tsx");
    expect(page).toContain("<h1");
    expect(page).toContain("Back to marketplace");
    expect(page).toContain("import.meta.env.DEV && this.state.error?.stack");
  });
});

describe("audit log includes order lifecycle actions", () => {
  it("merges orderEvents into the audit trail with readable actions, scoped by cooperative", async () => {
    const execute = vi.fn(async () => [{ key: "order-3", id: 3, actorUserId: 2, action: "order_approved", entityType: "order", entityId: 9, cooperativeId: 4, metadata: "{}", createdAt: new Date("2026-12-06T00:00:00Z"), actorName: "Officer" }]);
    const rows = await listAuditTrail({ execute }, { cooperativeId: 4, limit: 50, offset: 0 });
    expect(rows[0]).toMatchObject({ key: "order-3", action: "order_approved", entityType: "order", entityId: 9, cooperativeId: 4 });
    const text = JSON.stringify((execute.mock.calls[0][0] as unknown as { queryChunks: unknown[] }).queryChunks);
    expect(text).toContain('agricoop_app.\\"auditLogs\\"');
    expect(text).toContain('agricoop_app.\\"orderEvents\\"');
    expect(text).toContain("union all");
    for (const action of ORDER_AUDIT_ACTIONS) expect(text).toContain(`'${action}'`);
    expect(text).toContain('t.\\"cooperativeId\\" = ');
  });
  it("the audit endpoint uses it and the page keys rows by source", () => {
    expect(read("./routers.ts")).toContain("const rows = await listAuditTrail(db, { cooperativeId, action: input?.action, entityType: input?.entityType, limit, offset });");
    expect(read("../client/src/pages/AuditLogs.tsx")).toContain("key={row.key}");
  });
});

describe("used quotations show 'Ordered (#N)' instead of the place-order button", () => {
  it("buyer quotations carry orderedOrderId and My Orders uses it", () => {
    const db = read("./db.ts");
    const block = db.match(/export async function getBuyerQuotations[\s\S]*?^}/m)?.[0] ?? "";
    expect(block).toContain("orderedOrderId: sql<number | null>");
    expect(block).toContain("o.status <> 'cancelled'");
    const dash = read("../client/src/components/BuyerQuotationCard.tsx");
    expect(dash).toContain('quotation.status === "accepted" && row.orderedOrderId != null');
    expect(dash).toContain("Ordered (#{row.orderedOrderId})");
    expect(dash).toContain('quotation.status === "accepted" && row.orderedOrderId == null');
  });
});
