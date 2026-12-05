import { sql, type SQL } from "drizzle-orm";

export const CLIENT_REQUEST_INDEX = "orders_buyer_client_request_idx";

type SqlExecutor = { execute: (query: SQL) => Promise<unknown> };

/** Existing order (and its order conversation) for this buyer's checkout request id, if any. */
export async function findOrderByClientRequest(
  executor: SqlExecutor,
  buyerId: number,
  clientRequestId: string,
): Promise<{ orderId: number; conversationId: number | null } | null> {
  const rows = Array.from(await executor.execute(sql`
    select o.id as "orderId",
           (select c.id from agricoop_app.conversations c
             where c."orderId" = o.id order by c.id limit 1) as "conversationId"
      from agricoop_app.orders o
     where o."buyerId" = ${buyerId} and o."clientRequestId" = ${clientRequestId}
     limit 1
  `) as Iterable<{ orderId: number; conversationId: number | null }>);
  const row = rows[0];
  return row ? { orderId: Number(row.orderId), conversationId: row.conversationId == null ? null : Number(row.conversationId) } : null;
}

/** True when an error (or its cause chain) is the unique violation on the client-request index. */
export function isClientRequestConflict(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; current && depth < 5; depth += 1) {
    const candidate = current as { code?: unknown; constraint_name?: unknown; constraint?: unknown; cause?: unknown };
    if (candidate.code === "23505" && (candidate.constraint_name === CLIENT_REQUEST_INDEX || candidate.constraint === CLIENT_REQUEST_INDEX)) {
      return true;
    }
    current = candidate.cause;
  }
  return false;
}
