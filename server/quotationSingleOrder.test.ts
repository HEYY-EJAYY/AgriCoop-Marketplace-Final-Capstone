import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { findOrderForQuotation } from "./orderIdempotency";

const routers = readFileSync(new URL("./routers.ts", import.meta.url), "utf8");
const dashboard = readFileSync(new URL("../client/src/pages/Dashboard.tsx", import.meta.url), "utf8");

describe("one accepted quotation yields one order", () => {
  it("finds the live order placed from a quotation via its order conversation, ignoring cancelled orders", async () => {
    const execute = vi.fn(async () => [{ orderId: 41 }]);
    expect(await findOrderForQuotation({ execute }, 7)).toBe(41);
    const text = JSON.stringify((execute.mock.calls[0][0] as unknown as { queryChunks: unknown[] }).queryChunks);
    expect(text).toContain('c.\\"quotationId\\" = ');
    expect(text).toContain("o.status <> 'cancelled'");
    expect(await findOrderForQuotation({ execute: vi.fn(async () => []) }, 7)).toBeNull();
  });

  it("orders.create rejects a reused quotation right after locking it (CONFLICT)", () => {
    const lock = routers.indexOf("order_create_lock_quotation(${input.quotationId}::integer)");
    const guard = routers.indexOf("const existingQuotedOrder = await findOrderForQuotation(tx, quotation.id);");
    const price = routers.indexOf("currentQuotedPrice = quotation.quotedPriceCents;");
    expect(lock).toBeGreaterThan(0);
    expect(guard).toBeGreaterThan(lock);
    expect(price).toBeGreaterThan(guard);
    expect(routers.slice(guard, price)).toContain('code: "CONFLICT"');
  });

  it("the client-request duplicate check still runs first, so a double-click returns the first order", () => {
    const dup = routers.indexOf("findOrderByClientRequest(tx,");
    const guard = routers.indexOf("const existingQuotedOrder");
    expect(dup).toBeGreaterThan(0);
    expect(dup).toBeLessThan(guard);
  });

  it("'Place order at quoted price' sends a stable clientRequestId per quotation", () => {
    expect(dashboard).toContain("const quotedOrderRequestIds = useRef(new Map<string, string>());");
    expect(dashboard).toContain("clientRequestId: requestIdFor(quotedOrderRequestIds.current, `quotation:${row.quotation.id}:${quotedPaymentMethod}`)");
  });
});
