import { describe, expect, it } from "vitest";
import { databasePoolMax } from "./db";

describe("database pool size", () => {
  it("allows concurrent requests per function instance (not 1)", () => {
    expect(databasePoolMax({} as NodeJS.ProcessEnv)).toBe(10);
  });

  it("can be tuned with DATABASE_POOL_MAX within 1..50", () => {
    expect(databasePoolMax({ DATABASE_POOL_MAX: "4" } as NodeJS.ProcessEnv)).toBe(4);
    expect(databasePoolMax({ DATABASE_POOL_MAX: "0" } as NodeJS.ProcessEnv)).toBe(10);
    expect(databasePoolMax({ DATABASE_POOL_MAX: "500" } as NodeJS.ProcessEnv)).toBe(10);
    expect(databasePoolMax({ DATABASE_POOL_MAX: "x" } as NodeJS.ProcessEnv)).toBe(10);
  });
});
