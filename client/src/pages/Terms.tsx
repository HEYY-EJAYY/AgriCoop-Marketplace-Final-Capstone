import { PageFrame, marketingShellClass } from "@/components/AgriShell";
import { Link } from "wouter";

/**
 * Terms of use. Plain-language terms for the cooperative marketplace; reviewed by the project team,
 * not by a lawyer (see docs/KNOWN_LIMITATIONS.md). Update LAST_UPDATED when the text changes.
 */
export const TERMS_LAST_UPDATED = "12 December 2026";

const sections: Array<{ title: string; body: React.ReactNode }> = [
  {
    title: "Who we are",
    body: "AgriCoop is an online marketplace that connects buyers with farmers who sell through agricultural cooperatives. AgriCoop lists produce, records orders, quotations, messages and payments, and helps cooperatives oversee their members' trade. The seller and the buyer are the parties to each sale; the cooperative oversees it.",
  },
  {
    title: "Accounts",
    body: (
      <ul className="list-disc space-y-1 pl-5">
        <li>Give true information and keep your password private. You are responsible for activity on your account.</li>
        <li>Sellers and cooperative officers are verified before they can list or approve. We may ask for an ID and may refuse, suspend or close accounts that break these terms or the law.</li>
        <li>You can ask us to delete your account at any time (see the <Link href="/privacy">Privacy notice</Link>).</li>
      </ul>
    ),
  },
  {
    title: "Listings, prices and quotations",
    body: "Sellers are responsible for accurate listings: product, quality grade, price per unit, stock and minimum order. Listings are reviewed by the cooperative before buyers see them. A quotation is a seller's offer for a specific quantity; it becomes an order only when the buyer accepts it and places the order.",
  },
  {
    title: "Orders, pickup and delivery",
    body: "An order is confirmed when the cooperative officer approves it. Stock is reserved while an order is open. Pickup happens at the cooperative's address and hours shown at checkout; delivery details are agreed through the order chat. Either side may cancel before fulfilment as the order page allows; a paid order is cancelled only after a full refund.",
  },
  {
    title: "Payments and refunds",
    body: (
      <ul className="list-disc space-y-1 pl-5">
        <li><strong>Cash</strong> on pickup or delivery: the officer records the payment when the full amount is received.</li>
        <li><strong>QR payment</strong> to the cooperative or seller account shown: upload your receipt; the officer verifies it.</li>
        <li><strong>Pay Online (instant)</strong>, when the cooperative turns it on: processed by PayMongo (QR Ph). AgriCoop never sees or stores your bank or e-wallet details.</li>
        <li>Refunds are made through the same channel you paid with and are recorded on the order.</li>
      </ul>
    ),
  },
  {
    title: "Acceptable use",
    body: "Do not post false, harmful or illegal content, impersonate others, harass other users, try to get around security or access controls, or use AgriCoop to sell products you are not allowed to sell. Messages are for arranging orders; keep them respectful.",
  },
  {
    title: "Availability and liability",
    body: "We work to keep AgriCoop available and accurate, but it is provided as is. AgriCoop is not responsible for the quality of produce or for disputes between buyers and sellers beyond helping the cooperative resolve them. Nothing in these terms limits rights you have under Philippine consumer law.",
  },
  {
    title: "Changes and contact",
    body: (
      <>
        We may update these terms; the date below changes when we do. Questions or complaints: use the <Link href="/support">Support page</Link>. These terms are governed by the laws of the Republic of the Philippines.
      </>
    ),
  },
];

export default function Terms() {
  return (
    <PageFrame>
      <main className={`${marketingShellClass} py-12`}>
        <h1 className="font-display text-4xl font-bold text-[#1e4933]">Terms of use</h1>
        <p className="mt-3 max-w-2xl leading-7 text-[#4c5f52]">
          These terms explain how AgriCoop works and what we expect from buyers, sellers and cooperatives. By creating an account you agree to them and to the <Link href="/privacy">Privacy notice</Link>.
        </p>
        <p className="mt-2 text-sm text-[#5a6d5f]">Last updated {TERMS_LAST_UPDATED}.</p>
        <div className="mt-8 space-y-5">
          {sections.map(section => (
            <section key={section.title} className="agri-card p-5 sm:p-6">
              <h2 className="font-display text-2xl font-bold text-[#264f37]">{section.title}</h2>
              <div className="mt-2 max-w-3xl leading-7 text-[#4c5f52]">{section.body}</div>
            </section>
          ))}
        </div>
      </main>
    </PageFrame>
  );
}
