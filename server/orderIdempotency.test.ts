import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CLIENT_REQUEST_INDEX, isClientRequestConflict } from "./orderIdempotency";

describe("isClientRequestConflict", () => {
  it("recognises the unique violation on the client-request index, including wrapped causes", () => {
    expect(isClientRequestConflict({ code: "23505", constraint_name: CLIENT_REQUEST_INDEX })).toBe(true);
    expect(isClientRequestConflict(new Error("Failed query", { cause: { code: "23505", constraint_name: CLIENT_REQUEST_INDEX } }))).toBe(true);
  });

  it("ignores other errors and other unique indexes", () => {
    expect(isClientRequestConflict({ code: "23505", constraint_name: "orders_demo_seed_key_idx" })).toBe(false);
    expect(isClientRequestConflict({ code: "40001" })).toBe(false);
    expect(isClientRequestConflict(new Error("boom"))).toBe(false);
    expect(isClientRequestConflict(undefined)).toBe(false);
  });
});

describe("orders.create idempotency wiring", () => {
  const routers = readFileSync(new URL("./routers.ts", import.meta.url), "utf8");
  const migration = readFileSync(new URL("../supabase/migrations/20261205135351_order_client_request_id.sql", import.meta.url), "utf8");

  it("accepts an optional uuid and stores it on the order", () => {
    expect(routers).toContain("clientRequestId: z.string().uuid().optional(),");
    expect(routers).toMatch(/pickupDetails,\s*clientRequestId,\s*\}\)\.returning\(\{ id: orders\.id \}\)/);
  });

  it("returns the existing order after taking the product locks, with a unique-index backstop", () => {
    const lock = routers.indexOf("order_create_lock_products");
    const lookup = routers.indexOf("findOrderByClientRequest(tx, buyer.id, clientRequestId)");
    expect(lock).toBeGreaterThan(0);
    expect(lookup).toBeGreaterThan(lock);
    expect(routers).toContain("isClientRequestConflict(error)");
  });

  it("migration adds the column and the (buyerId, clientRequestId) unique index", () => {
    expect(migration).toMatch(/ADD COLUMN IF NOT EXISTS "clientRequestId" uuid/);
    expect(migration).toMatch(/CREATE UNIQUE INDEX IF NOT EXISTS orders_buyer_client_request_idx\s+ON agricoop_app\.orders \("buyerId", "clientRequestId"\)/);
  });
});
