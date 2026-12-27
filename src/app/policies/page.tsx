import type { Metadata } from "next";
import { Logo } from "@/components/Logo";
import { BUSINESS, COMMISSION_PCT, FILE_RETENTION_HOURS, READY_RETENTION_HOURS, UNPAID_EXPIRY_HOURS } from "@/lib/config";

export const metadata: Metadata = { title: "Terms, privacy & refunds" };

const updated = "17 December 2026";

export default function Policies() {
  return (
    <main className="min-h-dvh bg-paper">
      <header className="bg-white border-b border-line">
        <div className="mx-auto max-w-3xl px-4 h-14 flex items-center">
          <Logo size={26} />
        </div>
      </header>
      <article className="mx-auto max-w-3xl px-4 py-8 space-y-8 text-[15px] leading-relaxed text-ink-2 [&_h2]:text-ink [&_h2]:text-xl [&_h2]:font-bold [&_h2]:mb-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1">
        <div>
          <h1 className="text-3xl font-bold text-ink">Terms, privacy &amp; refunds</h1>
          <p className="text-sm text-muted mt-1">Last updated {updated}</p>
        </div>

        <nav className="flex flex-wrap gap-2 text-sm">
          {[
            ["#terms", "Terms of use"],
            ["#privacy", "Privacy"],
            ["#refunds", "Cancellations & refunds"],
            ["#shipping", "Delivery"],
            ["#contact", "Contact us"],
          ].map(([h, l]) => (
            <a key={h} href={h} className="chip">
              {l}
            </a>
          ))}
        </nav>

        <section id="terms">
          <h2>Terms of use</h2>
          <p>
            {BUSINESS.name} (&ldquo;Xero&rdquo;, operated by {BUSINESS.operator}) is a website that lets customers send
            print jobs to independent print and xerox shops (&ldquo;shops&rdquo;) and pay for them online. The printing and
            any other services (lamination, binding, photos and so on) are provided by the shop you choose. Each shop sets
            its own prices, which are shown before you pay.
          </p>
          <ul>
            <li>You must only upload documents you have the right to print. Don&apos;t upload unlawful content.</li>
            <li>The price shown at checkout is the amount you pay. Xero charges no extra fee to customers.</li>
            <li>
              Shops pay Xero a platform fee (either {COMMISSION_PCT}% of each order or a fixed monthly fee) after their first 7 free days. Shops pay this
              separately; it never changes your price.
            </li>
            <li>Orders are printed in the order they are paid for. Waiting times are estimates.</li>
            <li>Shops can cancel an order they cannot fulfil; you are then refunded as described below.</li>
          </ul>
        </section>

        <section id="privacy">
          <h2>Privacy</h2>
          <ul>
            <li>
              <b>Your files</b> are stored privately and can only be opened by the shop you sent them to. They are deleted
              automatically when you tap &ldquo;COLLECTED&rdquo;, {READY_RETENTION_HOURS} hours after your prints are ready, or {FILE_RETENTION_HOURS} hours
              after you place the order, whichever comes first (it can take up to an hour more). Xero staff do not view your files.
            </li>
            <li>
              <b>What we collect:</b> your name and mobile number (so the shop can call you), the order details and payment
              status. If you allow location, it is used only in your browser to sort nearby shops and is not stored.
            </li>
            <li>
              <b>Payments</b> are processed by Razorpay. Xero never sees or stores your card, UPI PIN or bank details.
            </li>
            <li>We don&apos;t sell your data. Order records (without files) are kept for accounting and tax purposes.</li>
            <li>To ask for your data to be deleted, contact us using the details below.</li>
          </ul>
        </section>

        <section id="refunds">
          <h2>Cancellations &amp; refunds</h2>
          <ul>
            <li>You can cancel an unpaid order at any time from your order page.</li>
            <li>
              If the shop cancels or cannot print a paid order, the full amount is refunded automatically to your original
              payment method. Refunds usually reach you in 5–7 working days, depending on your bank.
            </li>
            <li>
              If you pay after an order has expired ({UNPAID_EXPIRY_HOURS} hours after it was placed without payment), the
              payment is refunded automatically in full.
            </li>
            <li>
              Once printing has started, an order can&apos;t be cancelled by the customer. If your prints are wrong because of a
              shop error, tell the shop at the counter or contact us within 48 hours and we will arrange a reprint or refund.
            </li>
            <li>Payments made by cash or directly to the shop&apos;s UPI are refunded by the shop.</li>
          </ul>
        </section>

        <section id="shipping">
          <h2>Delivery</h2>
          <p>
            Xero does not ship anything. You collect your prints in person at the shop you chose, usually the same day,
            once your order shows &ldquo;Ready&rdquo;.
          </p>
        </section>

        <section id="contact">
          <h2>Contact us</h2>
          <ul>
            <li>Business: {BUSINESS.name}, operated by {BUSINESS.operator}</li>
            {BUSINESS.email && (
              <li>
                Email: <a className="text-brand underline" href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a>
              </li>
            )}
            {BUSINESS.phone && <li>Phone: {BUSINESS.phone}</li>}
            <li>Address: {BUSINESS.address}</li>
          </ul>
        </section>
      </article>
    </main>
  );
}
