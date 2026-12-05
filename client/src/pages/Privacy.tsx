import { PageFrame, marketingShellClass } from "@/components/AgriShell";
import { Link } from "wouter";
import { PRIVACY_REQUEST_HREF } from "@/lib/supportCategories";

/**
 * DRAFT privacy notice for Joan's review before it is treated as final.
 * Written against the Philippine Data Privacy Act of 2012 (RA 10173).
 * Items in [brackets] must be filled in by the project owner; nothing here
 * should be presented as legal advice.
 */

const sections: Array<{ title: string; body: React.ReactNode }> = [
  {
    title: "What we collect",
    body: (
      <ul className="list-disc space-y-1 pl-5">
        <li>Account details: name, email address, password (stored by our sign-in provider, never readable by staff), role, and cooperative.</li>
        <li>Contact and delivery details you enter: phone number and address.</li>
        <li>Verification documents you upload (for example a valid ID), only when you request seller or officer access.</li>
        <li>Marketplace records: listings, quotations, orders, payment notes, payment-proof images, and messages.</li>
        <li>Basic activity logs, such as when an order or listing changes, to keep transactions accountable.</li>
      </ul>
    ),
  },
  {
    title: "Why we collect it",
    body: "To create your account, match buyers with cooperative sellers, process and track orders, verify sellers and officers, coordinate payment and delivery or pickup, prevent misuse, and answer support requests. We do not sell your data or use it for advertising.",
  },
  {
    title: "Who can see it",
    body: (
      <ul className="list-disc space-y-1 pl-5">
        <li>The buyer and seller on an order see each other's name, contact number and the delivery or pickup address needed to complete it. Email addresses are not shared between them.</li>
        <li>Cooperative officers see records for their own cooperative. Platform administrators can see records across cooperatives to run and secure the service.</li>
        <li>Verification documents and payment proofs are stored privately and shown only to authorized reviewers.</li>
        <li>Our service providers host the data (Supabase for the database and files, Vercel for the website).</li>
      </ul>
    ),
  },
  {
    title: "How long we keep it",
    body: "We keep your account information while your account is active. When you ask us to delete your account, we delete or anonymise your personal information within 30 days. Order and transaction records may be kept for up to 5 years so cooperatives can keep accurate sales records and settle disputes. After that, they are deleted or anonymised.",
  },
  {
    title: "Your rights",
    body: "Under the Data Privacy Act you may ask to be informed about, access, correct, object to the processing of, or erase or block your personal data, and to obtain a copy of it. You may also file a complaint with the National Privacy Commission (privacy.gov.ph).",
  },
  {
    title: "How to make a request",
    body: (
      <>
        You can correct your name, contact number and address yourself on your <Link href="/profile">Profile</Link>. For access, a copy of your data, or deletion, contact us below.
        <span className="mt-3 block">
          <strong>Data-protection contact:</strong> AgriCoop Marketplace project team, attention: Joan Athan Nelle Cahiyang. Send privacy requests through the <Link href={PRIVACY_REQUEST_HREF}>Support page</Link> (choose the &lsquo;Privacy&rsquo; category). We aim to reply within 15 days.
        </span>
      </>
    ),
  },
];

export default function Privacy() {
  return (
    <PageFrame>
      <main className={`${marketingShellClass} py-12`}>
        <p className="rounded-xl border border-[#e3c98a] bg-[#fff6dd] px-4 py-3 text-sm font-semibold text-[#6b4f12]" role="note">
          Draft for review: this notice has not been finalized and is not legal advice.
        </p>
        <h1 className="mt-6 font-display text-4xl font-bold text-[#1e4933]">Privacy notice</h1>
        <p className="mt-3 max-w-2xl leading-7 text-[#4c5f52]">
          AgriCoop handles personal data in line with the Philippine Data Privacy Act of 2012 (Republic Act No. 10173). This page explains, in plain language, what we collect and what you can do about it.
        </p>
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
