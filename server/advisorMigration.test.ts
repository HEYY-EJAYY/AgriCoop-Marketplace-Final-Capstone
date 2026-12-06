import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync(new URL("../supabase/migrations/20261206120000_advisor_rls_initplan_and_indexes.sql", import.meta.url), "utf8");
const body = sql.split("\n").filter(line => !line.trim().startsWith("--")).join("\n");

describe("advisor migration (performance only, same access rules)", () => {
  it("wraps per-row calls in a scalar sub-select", () => {
    expect(body).toContain("AND (SELECT current_setting('agricoop.profile_verification_upload_verified', true)) = '1'");
    expect(body).toContain(`JOIN agricoop_app.users me ON me."openId"::text = ((SELECT auth.uid() AS uid))::text`);
    expect(body).not.toMatch(/(?<!SELECT )current_setting\('agricoop\.profile_verification_upload_verified'/);
  });
  it("keeps the same access conditions", () => {
    for (const condition of [`status = 'pending'::agricoop_app.user_verification_status`, `"reviewedBy" IS NULL`, `"storagePath" LIKE ('profile-verification-documents/'`, `o."buyerId" = me.id`, `o."sellerId" = me.id`, `'superadmin'::agricoop_app.user_role`]) {
      expect(body).toContain(condition);
    }
    expect(body).toMatch(/FOR INSERT\s+TO authenticated/);
    expect(body).toMatch(/FOR SELECT\s+TO authenticated/);
  });
  it("drops only the duplicate index and adds the six foreign-key indexes", () => {
    expect(body.match(/DROP INDEX/g)).toHaveLength(1);
    expect(body).toContain("DROP INDEX IF EXISTS agricoop_app.order_history_order_created_idx;");
    for (const index of ["conversations_quotation_id_idx", "order_events_order_id_idx", "quotations_buyer_id_idx", "quotations_seller_id_idx", "transactions_buyer_id_idx", "transactions_seller_id_idx"]) {
      expect(body).toContain(`CREATE INDEX IF NOT EXISTS ${index}`);
    }
  });
});
