// Demo data on production: list it, or take it out of sight in one step.
//
// Demo data = every account whose email ends in @agricoop.demo, plus what they own: listings, orders,
// quotations, conversations. (The four role test accounts and the SuperAdmins are NOT demo data.)
//
//   node scripts/demo/demo-data.mjs --list                 read-only counts (default)
//   node scripts/demo/demo-data.mjs --remove --yes         soft-remove: cancels open demo orders,
//                                                          archives demo listings, soft-deletes demo users
//
// --remove is reversible from the database (it only sets status/deletedAt; nothing is hard-deleted) and
// writes one orderEvents row per cancelled order. Run the backup workflow first.
// Uses DATABASE_URL from .env.local (or the environment). Never prints the connection string.
import postgres from "postgres";
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set (.env.local).");
const remove = process.argv.includes("--remove");
if (remove && !process.argv.includes("--yes")) throw new Error("Add --yes to confirm --remove (run the backup workflow first).");

const sql = postgres(url, { max: 1, prepare: false });
const DEMO = sql`select id from agricoop_app.users where email ilike '%@agricoop.demo'`;
try {
  const [counts] = await sql`
    with d as (${DEMO})
    select
      (select count(*) from d)::int as users,
      (select count(*) from agricoop_app.products where "sellerId" in (select id from d) and "deletedAt" is null)::int as listings,
      (select count(*) from agricoop_app.orders where ("buyerId" in (select id from d) or "sellerId" in (select id from d)))::int as orders,
      (select count(*) from agricoop_app.orders where ("buyerId" in (select id from d) or "sellerId" in (select id from d)) and status in ('submitted','confirmed','ready'))::int as open_orders,
      (select count(*) from agricoop_app.quotations where "buyerId" in (select id from d) or "sellerId" in (select id from d))::int as quotations,
      (select count(*) from agricoop_app.conversations where "buyerId" in (select id from d) or "sellerId" in (select id from d))::int as conversations`;
  console.log(JSON.stringify({ demoData: counts }));
  if (!remove) process.exit(0);

  await sql.begin(async tx => {
    const open = await tx`
      select id, status from agricoop_app.orders
      where ("buyerId" in (${DEMO}) or "sellerId" in (${DEMO})) and status in ('submitted','confirmed','ready')
      for update`;
    for (const { id, status } of open) {
      await tx`update agricoop_app.orders set status = 'cancelled', "updatedAt" = now() where id = ${id}`;
      await tx`insert into agricoop_app."orderEvents" ("orderId", action, "fromStatus", "toStatus", note) values (${id}, 'status_change', ${status}, 'cancelled', 'Demo data removed (scripts/demo/demo-data.mjs)')`;
    }
    const listings = await tx`update agricoop_app.products set status = 'archived', "deletedAt" = now() where "sellerId" in (${DEMO}) and "deletedAt" is null returning id`;
    const people = await tx`update agricoop_app.users set "deletedAt" = now() where email ilike '%@agricoop.demo' and "deletedAt" is null returning id`;
    console.log(JSON.stringify({ removed: { cancelledOrders: open.length, archivedListings: listings.length, softDeletedUsers: people.length } }));
  });
} finally {
  await sql.end({ timeout: 5 });
}
