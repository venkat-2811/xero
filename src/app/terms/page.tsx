import type { Metadata } from "next";
import Link from "next/link";
import { MailLink, PhoneLink, TextPage } from "@/components/Site";
import { BUSINESS, COMMISSION_PCT, FREE_DAYS, MONTHLY_PLAN_PRICE } from "@/lib/config";
import { rupees } from "@/lib/pricing";

export const metadata: Metadata = {
  title: "Terms & conditions",
  description: "The terms for using Xero by Fndora to order prints or to run a print shop's ordering page.",
  alternates: { canonical: "/terms" },
};

export default function Terms() {
  return (
    <TextPage title="Terms & conditions" updated="29 December 2026">
      <section>
        <h2>1. Company&apos;s legal terms</h2>
        <p>
          This website, xero.fndora.com (&ldquo;Xero&rdquo;), is owned and operated by {BUSINESS.legalName}, a sole proprietorship of {BUSINESS.operator}{" "}
          (&ldquo;we&rdquo;, &ldquo;us&rdquo;), at {BUSINESS.address}. By using Xero you agree to these terms, our{" "}
          <Link href="/privacy" className="text-brand-dark underline">privacy policy</Link> and our{" "}
          <Link href="/refunds" className="text-brand-dark underline">refund and cancellation policy</Link>. If you don&apos;t agree, please don&apos;t use Xero.
        </p>
      </section>
      <section>
        <h2>2. What Xero does</h2>
        <p>
          Xero lets customers send print jobs to independent print and photocopy shops. The printing and any other service (such as lamination,
          binding or photos) is done by the shop you choose, and the shop is responsible for its quality. Each shop decides what it offers and sets its
          own prices.
        </p>
      </section>
      <section>
        <h2>3. Orders, prices and payment</h2>
        <ul>
          <li>The full price is shown before you place an order. Customers pay Xero no extra fee.</li>
          <li>Prices are in Indian rupees and include any tax the shop has to charge.</li>
          <li>You pay using the methods shown at checkout. An order is printed after the shop confirms the payment.</li>
          <li>Waiting times and queue positions are estimates.</li>
          <li>A shop can cancel an order it can&apos;t complete. Any money you paid for it is returned under our refund policy.</li>
        </ul>
      </section>
      <section>
        <h2>4. Your responsibilities</h2>
        <ul>
          <li>Give a correct name and mobile number, so the shop can reach you.</li>
          <li>Check your files, page choices and number of copies before you order.</li>
          <li>Only upload documents you have the right to print. Don&apos;t upload anything unlawful, forged, or that breaks someone else&apos;s rights.</li>
          <li>Don&apos;t try to break, overload or get around the security of the website.</li>
          <li>Parents or guardians should order for children under 18.</li>
        </ul>
      </section>
      <section>
        <h2>5. Shop owners</h2>
        <ul>
          <li>Shops must give correct details, honour the prices they set, and use customers&apos; files only to complete their orders.</li>
          <li>
            Xero is free for a shop&apos;s first {FREE_DAYS} days. After that the shop pays the plan it chose: {COMMISSION_PCT}% of each order, billed weekly, or{" "}
            {rupees(MONTHLY_PLAN_PRICE)} a month.
          </li>
          <li>If no plan is chosen or a bill is overdue, new orders are paused until that is settled.</li>
        </ul>
      </section>
      <section>
        <h2>6. Intellectual property</h2>
        <p>
          The Xero by Fndora website, its design, text, logo and software belong to {BUSINESS.legalName} or its licensors. You may use them only to use
          the service, and may not copy, resell or reverse-engineer them without written permission. Your documents remain yours. You allow us and the
          shop you chose to store, process and print them only to complete your order. Images found through our image search belong to their owners and
          are subject to the licence shown.
        </p>
      </section>
      <section>
        <h2>7. Termination</h2>
        <p>
          You can stop using Xero at any time, and shop owners can close their account by contacting us. We may suspend or end access if someone breaks
          these terms, misuses the service, doesn&apos;t pay a bill or puts others at risk, or if the law requires it. Where reasonable we give notice first.
          Paid orders are completed or refunded, and amounts already owed stay payable.
        </p>
      </section>
      <section>
        <h2>8. Limitation of liability</h2>
        <p>
          We work to keep Xero running and secure, but it is provided as it is and may sometimes be unavailable. As far as the law allows, we are not
          liable for the quality or delay of a shop&apos;s work, for mistakes in files you upload, or for indirect losses such as lost profit or a missed
          deadline. Our total liability for an order is limited to the amount paid for that order. Nothing here takes away rights you have under Indian
          consumer law, or limits liability that can&apos;t be limited by law.
        </p>
      </section>
      <section>
        <h2>9. Governing law</h2>
        <p>
          These terms are governed by the laws of India. The courts in Hyderabad, Telangana have jurisdiction over any dispute, subject to the rights
          consumers have under the Consumer Protection Act, 2019. Please contact us first, so we can try to settle it directly.
        </p>
      </section>
      <section>
        <h2>10. Changes and contact</h2>
        <p>
          We may update these terms. The date at the top shows the latest version, and the terms on this page when you place an order apply to that
          order. Questions: <MailLink /> or <PhoneLink />.
        </p>
      </section>
    </TextPage>
  );
}
