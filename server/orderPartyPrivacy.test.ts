import { describe, expect, it } from "vitest";
import { redactCounterpartyEmails } from "./orderAccess";

const detail = {
  order: { id: 1 },
  buyer: { id: 10, name: "Buyer", email: "buyer@example.test", phone: "1" },
  seller: { id: 20, name: "Seller", email: "seller@example.test", phone: "2" },
};

describe("redactCounterpartyEmails", () => {
  it("hides the seller's email from the buyer but keeps the buyer's own", () => {
    const out = redactCounterpartyEmails(detail, { id: 10, role: "buyer" });
    expect(out.buyer?.email).toBe("buyer@example.test");
    expect(out.seller?.email).toBeNull();
    expect(out.seller?.phone).toBe("2");
  });

  it("hides the buyer's email from the seller", () => {
    const out = redactCounterpartyEmails(detail, { id: 20, role: "seller" });
    expect(out.buyer?.email).toBeNull();
    expect(out.seller?.email).toBe("seller@example.test");
  });

  it("keeps both emails for cooperative staff", () => {
    expect(redactCounterpartyEmails(detail, { id: 99, role: "admin" })).toEqual(detail);
    expect(redactCounterpartyEmails(detail, { id: 98, role: "superadmin" })).toEqual(detail);
  });

  it("does not mutate the input and tolerates missing parties", () => {
    redactCounterpartyEmails(detail, { id: 10, role: "buyer" });
    expect(detail.seller.email).toBe("seller@example.test");
    expect(redactCounterpartyEmails({ buyer: null, seller: null }, { id: 1, role: "buyer" })).toEqual({ buyer: null, seller: null });
  });
});
