import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { assertLocalTestDatabaseUrl } from "../scripts/db-test/safety";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
vi.hoisted(() => {
  // db.ts reads DATABASE_URL on import. Only the throwaway local database is ever used here.
  if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
});

const ids = {
  buyer: randomUUID(),
  seller: randomUUID(),
  officer: randomUUID(),
  otherSeller: randomUUID(),
};
type Who = keyof typeof ids;

/** Runs the real router against real tables and RLS as buyer, seller and officer. */
describe.skipIf(!testDatabaseUrl)("order cancellation is shared by buyer, seller and officer", () => {
  let sql: ReturnType<typeof postgres>;
  const users = {} as Record<Who, { id: number; [key: string]: unknown }>;
  let cooperativeId: number;
  const productIds: number[] = [];

  const as = async (who: Who) => {
    const { appRouter } = await import("./routers");
    return appRouter.createCaller({
      req: { headers: {} }, res: {}, user: users[who], authUserId: ids[who], authResolution: "application_user_resolved",
    } as never);
  };

  const placeOrder = async (patch: { status?: string; paymentStatus?: string; paymentMethod?: string; transactionStatus?: string } = {}) => {
    const method = patch.paymentMethod ?? "cash_pickup";
    const [order] = await sql`
      insert into agricoop_app.orders ("buyerId", "sellerId", "cooperativeId", "orderType", status, "paymentStatus", "paymentMethod", "fulfillmentMethod", "totalCents")
      values (${users.buyer.id}, ${users.seller.id}, ${cooperativeId}, 'bulk', ${patch.status ?? "submitted"}, ${patch.paymentStatus ?? "pending"}, ${method}, 'pickup', 64200)
      returning id`;
    // Inserted highest product id first, so sorting by product would show the wrong order.
    for (const productId of [...productIds].reverse()) {
      await sql`insert into agricoop_app."orderItems" ("orderId", "productId", quantity, "unitPriceCents") values (${order!.id}, ${productId}, 10, 3210)`;
    }
    await sql`
      insert into agricoop_app.transactions ("orderId", "buyerId", "sellerId", "amountCents", "paymentMethod", status)
      values (${order!.id}, ${users.buyer.id}, ${users.seller.id}, 64200, ${method}, ${patch.transactionStatus ?? "recorded"})`;
    return order!.id as number;
  };

  const statusSeenBy = async (orderId: number) => {
    const buyer = (await (await as("buyer")).orders.buyerMine()).find(row => row.order.id === orderId);
    const seller = (await (await as("seller")).orders.sellerMine()).find(row => row.order.id === orderId);
    const officer = await (await as("officer")).orders.byId({ id: orderId });
    return [buyer?.order.status, seller?.order.status, officer?.order.status];
  };

  beforeAll(async () => {
    assertLocalTestDatabaseUrl(testDatabaseUrl);
    sql = postgres(testDatabaseUrl!, { max: 1, prepare: false, connection: { TimeZone: "UTC" } });
    const [coop] = await sql`
      insert into agricoop_app.cooperatives (name, "normalizedName", location, status, source)
      values ('Cancellation Test Coop', ${`cancellationtestcoop${Date.now()}`}, 'Butuan City', 'active', 'seed') returning id`;
    cooperativeId = coop!.id;
    for (const [who, role] of [["buyer", "buyer"], ["seller", "seller"], ["officer", "admin"], ["otherSeller", "seller"]] as const) {
      const [row] = await sql`
        insert into agricoop_app.users ("openId", name, email, "loginMethod", role, "approvalStatus", "verificationStatus", "cooperativeId")
        values (${ids[who]}, ${who}, ${`cancel-${who}@example.test`}, 'supabase', ${role}, 'approved', 'approved', ${role === "buyer" ? null : cooperativeId})
        returning *`;
      users[who] = row as never;
    }
    for (const name of ["Cassava", "Banana"]) {
      const [product] = await sql`
        insert into agricoop_app.products ("sellerId", "cooperativeId", name, category, variety, unit, "priceCents", "stockQty", "minOrderQty", status, "verificationStatus", visibility)
        values (${users.seller.id}, ${cooperativeId}, ${name}, 'Crop', 'Test', 'kg', 3210, 100, 1, 'published', 'approved', 'visible') returning id`;
      productIds.push(product!.id);
    }
  });
  afterAll(async () => { await sql?.end({ timeout: 5 }); });

  it("keeps an active order visible to all three even if it was hidden before the fix", async () => {
    const orderId = await placeOrder();
    await sql`insert into agricoop_app."threadStates" ("userId", channel, "threadId", "deletedAt") values (${users.seller.id}, 'seller_order', ${orderId}, now())`;
    await sql`insert into agricoop_app."threadStates" ("userId", channel, "threadId", "archivedAt") values (${users.buyer.id}, 'order', ${orderId}, now())`;
    expect(await statusSeenBy(orderId)).toEqual(["submitted", "submitted", "submitted"]);
    await (await as("officer")).orders.updateStatus({ orderId, status: "confirmed" });
    expect(await statusSeenBy(orderId)).toEqual(["confirmed", "confirmed", "confirmed"]);
    await (await as("seller")).orders.updateStatus({ orderId, status: "ready" });
    expect(await statusSeenBy(orderId)).toEqual(["ready", "ready", "ready"]);
  });

  it("refuses to archive active orders for the buyer and the seller", async () => {
    const orderId = await placeOrder();
    await expect((await as("seller")).orders.sellerUpdateArchive({ orderIds: [orderId], action: "archive" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect((await as("buyer")).orders.updateArchive({ orderIds: [orderId], action: "archive" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("cancels for everyone when the seller declines, releases stock and notifies the buyer and officer", async () => {
    const orderId = await placeOrder();
    const { getOpenOrderReservationQuantities, withServiceDatabaseScope } = await import("./db");
    const reserved = () => withServiceDatabaseScope(tx => getOpenOrderReservationQuantities(tx as never, [productIds[0]!]));
    const before = (await reserved()).get(productIds[0]!) ?? 0;
    const result = await (await as("seller")).orders.decline({ orderId, reason: "Crop was damaged" });
    expect(result.outcome).toBe("cancelled");
    expect(await statusSeenBy(orderId)).toEqual(["cancelled", "cancelled", "cancelled"]);
    expect((await reserved()).get(productIds[0]!) ?? 0).toBe(before - 10);
    const notified = await sql`select "userId", content from agricoop_app.notifications where "relatedEntityId" = ${orderId} and "relatedEntityType" = 'order'`;
    expect(notified.map(row => row.userId)).toEqual(expect.arrayContaining([users.buyer.id, users.officer.id]));
    expect(notified[0]!.content).toContain("Crop was damaged");
    const history = await sql`select "toValue", note from agricoop_app."orderHistory" where "orderId" = ${orderId}`;
    expect(history).toEqual([expect.objectContaining({ toValue: "cancelled", note: "Crop was damaged" })]);
    await expect((await as("officer")).orders.updateStatus({ orderId, status: "confirmed" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("shows a declined order as cancelled even if the seller had hidden it earlier", async () => {
    const orderId = await placeOrder();
    await sql`insert into agricoop_app."threadStates" ("userId", channel, "threadId", "deletedAt") values (${users.seller.id}, 'seller_order', ${orderId}, now() - interval '1 day')`;
    await (await as("seller")).orders.decline({ orderId, reason: "Out of stock" });
    expect(await statusSeenBy(orderId)).toEqual(["cancelled", "cancelled", "cancelled"]);
  });

  it("archives and restores a finished order for one user only", async () => {
    const orderId = await placeOrder({ status: "cancelled" });
    const seller = await as("seller");
    await seller.orders.sellerUpdateArchive({ orderIds: [orderId], action: "archive" });
    const has = (rows: Array<{ order: { id: number } }>) => rows.some(row => row.order.id === orderId);
    expect(has(await seller.orders.sellerMine())).toBe(false);
    expect(has(await seller.orders.sellerMine({ archived: true }))).toBe(true);
    expect((await seller.orders.sellerMineCounts()).archived).toBeGreaterThan(0);
    expect(has(await (await as("buyer")).orders.buyerMine())).toBe(true);
    await seller.orders.sellerUpdateArchive({ orderIds: [orderId], action: "restore" });
    expect(has(await seller.orders.sellerMine())).toBe(true);
  });

  it("lets a buyer cancel only before approval", async () => {
    const open = await placeOrder();
    await (await as("buyer")).orders.cancelMine({ orderId: open });
    expect(await statusSeenBy(open)).toEqual(["cancelled", "cancelled", "cancelled"]);
    const approved = await placeOrder({ status: "confirmed" });
    await expect((await as("buyer")).orders.cancelMine({ orderId: approved })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("sends a paid order to the officer instead of cancelling it, and notifies once", async () => {
    const orderId = await placeOrder({ paymentStatus: "paid", paymentMethod: "online_auto", transactionStatus: "paid" });
    const seller = await as("seller");
    expect((await seller.orders.decline({ orderId, reason: "Out of stock" })).outcome).toBe("officer_review");
    expect((await seller.orders.decline({ orderId, reason: "Out of stock" })).outcome).toBe("officer_review");
    expect(await statusSeenBy(orderId)).toEqual(["submitted", "submitted", "submitted"]);
    const [count] = await sql`select count(*)::int as n from agricoop_app.notifications where "relatedEntityId" = ${orderId} and "userId" = ${users.officer.id}`;
    expect(count!.n).toBe(1);
  });

  it("stops another seller from declining the order", async () => {
    const orderId = await placeOrder();
    await expect((await as("otherSeller")).orders.decline({ orderId, reason: "Not mine" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await statusSeenBy(orderId))[0]).toBe("submitted");
  });

  it("lists items in the order they were added, also after a cart quantity change", async () => {
    const orderId = await placeOrder();
    const buyer = await as("buyer");
    const order = (await buyer.orders.buyerMine()).find(row => row.order.id === orderId)!;
    expect(order.items.map(row => row.productName)).toEqual(["Banana", "Cassava"]);
    await buyer.cart.setQuantity({ productId: productIds[1]!, quantity: 2 });
    await buyer.cart.setQuantity({ productId: productIds[0]!, quantity: 2 });
    for (const [productId, quantity] of [[productIds[1]!, 9], [productIds[0]!, 5], [productIds[1]!, 3]] as const) {
      const { items } = await buyer.cart.setQuantity({ productId, quantity });
      expect(items.map(item => item.name)).toEqual(["Banana", "Cassava"]);
    }
  });
});
