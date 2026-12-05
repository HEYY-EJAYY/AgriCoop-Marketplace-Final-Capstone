import { sql, type SQL } from "drizzle-orm";

type SqlExecutor = { execute: (query: SQL) => Promise<unknown> };

/**
 * Order lifecycle actions shown on /admin/audit-logs. They are recorded in
 * agricoop_app."orderEvents" (with actor and from/to status) at the moment they
 * happen; the audit page merges them with agricoop_app."auditLogs".
 */
export const ORDER_AUDIT_ACTIONS = [
  "order_approved",
  "order_marked_ready",
  "order_payment_recorded",
  "order_payment_verified",
  "order_payment_rejected",
  "order_completed",
  "order_cancelled",
] as const;

const ORDER_EVENT_ACTION = sql`case
  when e.action = 'status_change' and e."toStatus" = 'confirmed' then 'order_approved'
  when e.action = 'status_change' and e."toStatus" = 'ready' then 'order_marked_ready'
  when e.action = 'status_change' and e."toStatus" = 'completed' then 'order_completed'
  when e.action = 'status_change' and e."toStatus" = 'cancelled' then 'order_cancelled'
  when e.action = 'cash_payment_received' then 'order_payment_recorded'
  when e.action = 'payment_proof_verified' then 'order_payment_verified'
  when e.action = 'payment_proof_rejected' then 'order_payment_rejected'
end`;

export type AuditTrailRow = {
  key: string;
  id: number;
  actorUserId: number | null;
  action: string;
  entityType: string;
  entityId: number | null;
  cooperativeId: number | null;
  metadata: string | null;
  createdAt: Date;
  actorName: string | null;
};

export async function listAuditTrail(executor: SqlExecutor, filter: {
  cooperativeId?: number;
  action?: string;
  entityType?: string;
  limit: number;
  offset: number;
}): Promise<AuditTrailRow[]> {
  const where: SQL[] = [];
  if (filter.cooperativeId !== undefined) where.push(sql`t."cooperativeId" = ${filter.cooperativeId}`);
  if (filter.action) where.push(sql`t.action = ${filter.action}`);
  if (filter.entityType) where.push(sql`t."entityType" = ${filter.entityType}`);
  const whereSql = where.length ? sql`where ${sql.join(where, sql` and `)}` : sql``;
  const rows = Array.from(await executor.execute(sql`
    select t.* from (
      select 'audit-' || a.id as key, a.id, a."actorUserId", a.action::text as action, a."entityType"::text as "entityType",
             a."entityId", a."cooperativeId", a.metadata::text as metadata, a."createdAt", u.name as "actorName"
        from agricoop_app."auditLogs" a
        left join agricoop_app.users u on u.id = a."actorUserId"
      union all
      select 'order-' || e.id as key, e.id, e."actorUserId", ${ORDER_EVENT_ACTION} as action, 'order' as "entityType",
             e."orderId" as "entityId", o."cooperativeId",
             json_build_object('from', e."fromStatus", 'to', e."toStatus", 'note', e.note)::text as metadata,
             e."createdAt", u.name as "actorName"
        from agricoop_app."orderEvents" e
        join agricoop_app.orders o on o.id = e."orderId"
        left join agricoop_app.users u on u.id = e."actorUserId"
       where e.action in ('status_change', 'cash_payment_received', 'payment_proof_verified', 'payment_proof_rejected')
         and (e.action <> 'status_change' or e."toStatus" in ('confirmed', 'ready', 'completed', 'cancelled'))
    ) t
    ${whereSql}
    order by t."createdAt" desc, t.key desc
    limit ${filter.limit} offset ${filter.offset}
  `) as Iterable<Record<string, unknown>>);
  return rows.map(row => ({
    key: String(row.key),
    id: Number(row.id),
    actorUserId: row.actorUserId == null ? null : Number(row.actorUserId),
    action: String(row.action),
    entityType: String(row.entityType),
    entityId: row.entityId == null ? null : Number(row.entityId),
    cooperativeId: row.cooperativeId == null ? null : Number(row.cooperativeId),
    metadata: row.metadata == null ? null : String(row.metadata),
    createdAt: row.createdAt instanceof Date ? row.createdAt : new Date(String(row.createdAt)),
    actorName: row.actorName == null ? null : String(row.actorName),
  }));
}
