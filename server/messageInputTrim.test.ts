import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("./routers.ts", import.meta.url), "utf8");

describe("message and ticket inputs reject whitespace-only text", () => {
  it("conversation send/create/open bodies are trimmed before the min-length check", () => {
    expect(source).not.toMatch(/body: z\.string\(\)\.min\(1\)\.max\(2000\)/);
    // Allows middleware (e.g. the per-user rate limit) between the procedure and its input.
    expect(source).toMatch(/send: protectedProcedure(?:\.use\([^)]*\)\))*\.input\(z\.object\(\{ conversationId: z\.number\(\)\.int\(\)\.positive\(\), body: z\.string\(\)\.trim\(\)\.min\(1\)\.max\(2000\) \}\)\)/);
  });

  it("support tickets bound category and description length", () => {
    expect(source).toContain("category: z.string().trim().min(1).max(80),");
    expect(source).toContain("description: z.string().trim().min(1).max(5000),");
  });
});
