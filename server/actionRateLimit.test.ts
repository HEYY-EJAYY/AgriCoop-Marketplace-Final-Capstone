import { readFileSync } from "node:fs";
import { TRPCError } from "@trpc/server";
import { describe, expect, it } from "vitest";
import { toUserFacingErrorMessage, USER_FACING_LOAD_ERROR } from "../shared/userFacingErrors";
import { ACTION_LIMITS, ActionRateLimiter, enforceActionRateLimit } from "./actionRateLimit";

describe("ActionRateLimiter", () => {
  it("allows up to the limit, then blocks with a retry time", () => {
    let now = 1_000;
    const limiter = new ActionRateLimiter(() => now);
    for (let i = 0; i < ACTION_LIMITS.message.limit; i += 1) limiter.consume("message", 7);
    expect(() => limiter.consume("message", 7)).toThrow(/Too many requests/);
    now += ACTION_LIMITS.message.windowMs;
    expect(() => limiter.consume("message", 7)).not.toThrow();
  });

  it("counts each user and each action separately", () => {
    const limiter = new ActionRateLimiter(() => 0);
    for (let i = 0; i < ACTION_LIMITS.qrReport.limit; i += 1) limiter.consume("qrReport", 1);
    expect(() => limiter.consume("qrReport", 1)).toThrow();
    expect(() => limiter.consume("qrReport", 2)).not.toThrow();
    expect(() => limiter.consume("message", 1)).not.toThrow();
  });

  it("surfaces a TOO_MANY_REQUESTS tRPC error whose message reaches the user", () => {
    const limiter = new ActionRateLimiter(() => 0);
    for (let i = 0; i < ACTION_LIMITS.supportTicket.limit; i += 1) enforceActionRateLimit("supportTicket", 3, limiter);
    let caught: unknown;
    try { enforceActionRateLimit("supportTicket", 3, limiter); } catch (error) { caught = error; }
    expect(caught).toBeInstanceOf(TRPCError);
    expect((caught as TRPCError).code).toBe("TOO_MANY_REQUESTS");
    expect(toUserFacingErrorMessage((caught as TRPCError).message, USER_FACING_LOAD_ERROR)).toMatch(/Too many requests/);
  });
});

describe("rate-limited endpoints", () => {
  const routers = readFileSync(new URL("./routers.ts", import.meta.url), "utf8");
  const part2 = readFileSync(new URL("./part2Routers.ts", import.meta.url), "utf8");
  const cases: Array<[string, string, string]> = [
    [routers, "send", "message"],
    [routers, "createTicket", "supportTicket"],
    [routers, "reply", "supportReply"],
    [routers, "reportIssue", "qrReport"],
    [routers, "uploadProfileImage", "upload"],
    [routers, "requestVerificationUpload", "upload"],
    [routers, "uploadOnlinePaymentQr", "upload"],
    [routers, "uploadImage", "upload"],
    [routers, "uploadQr", "upload"],
    [routers, "uploadProof", "upload"],
    [routers, "uploadCheckoutReceipt", "upload"],
    [routers, "uploadQrImage", "upload"],
    [part2, "createUploadIntent", "upload"],
  ];
  for (const [source, name, action] of cases) {
    it(`${name} uses rateLimit("${action}")`, () => {
      expect(source).toContain(` ${name}: protectedProcedure.use(rateLimit("${action}"))`);
    });
  }
});
