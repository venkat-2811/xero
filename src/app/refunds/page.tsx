import type { Metadata } from "next";
import { MailLink, PhoneLink, TextPage } from "@/components/Site";
import { UNPAID_EXPIRY_HOURS } from "@/lib/config";

export const metadata: Metadata = {
  title: "Refund & cancellation policy",
  description: "How to cancel a print order on Xero by Fndora, and when and how refunds are paid.",
  alternates: { canonical: "/refunds" },
};

const TABLE: [string, string, string][] = [
  ["You cancel before paying", "Nothing to refund", "Immediately"],
  ["The shop cancels or can't print a paid order", "Full refund", "Started the same day"],
  ["You paid and want to cancel before printing starts", "Full refund", "Within 2 working days of your request"],
  ["Prints are wrong or damaged because of the shop", "Free reprint, or refund of the affected prints", "Reprint usually the same day; refund within 2 working days"],
  ["Printing has started, or your file or choices were wrong", "No refund", "—"],
];

export default function Refunds() {
  return (
    <TextPage
      title="Refund & cancellation policy"
      updated="29 December 2026"
      intro="Prints are made specially for you, so they can't be returned or exchanged once printing starts. If the shop makes a mistake, you get a reprint or a refund."
    >
      <section>
        <h2>How to cancel</h2>
        <ul>
          <li><b>On your order page:</b> tap &ldquo;Cancel order&rdquo; any time before you pay and before printing starts.</li>
          <li><b>After paying:</b> tell the shop at the counter or by phone, or contact us at <PhoneLink /> or <MailLink />, before printing starts.</li>
          <li>Unpaid online orders are cancelled automatically after {UNPAID_EXPIRY_HOURS} hours.</li>
        </ul>
      </section>
      <section>
        <h2>When you get a refund</h2>
        <div className="card overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-muted">
              <tr>
                {["What happened", "What you get", "When we start it"].map((h) => (
                  <th key={h} className="px-4 py-3 font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {TABLE.map((r) => (
                <tr key={r[0]} className="border-t border-line align-top">
                  {r.map((c, i) => (
                    <td key={i} className={`px-4 py-3 ${i === 1 ? "font-medium text-ink" : ""}`}>{c}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>Please report wrong or damaged prints within 48 hours of collecting them. Bring or send a photo of the prints.</p>
      </section>
      <section>
        <h2>How refunds are paid</h2>
        <ul>
          <li><b>Paid online on Xero:</b> back to the same UPI account, card or bank account. It usually arrives 5–7 working days after we start it, depending on your bank.</li>
          <li><b>Paid to the shop&apos;s UPI ID or in cash:</b> the shop returns it by UPI or cash. If it doesn&apos;t within 2 working days, contact us and we will help.</li>
        </ul>
      </section>
      <section>
        <h2>Collection, not delivery</h2>
        <p>We don&apos;t ship anything. You collect your prints at the shop you chose, usually the same day, once the order shows &ldquo;Ready&rdquo;.</p>
      </section>
      <section>
        <h2>Shop owners&apos; plan fees</h2>
        <p>
          Shops can switch plans or turn off autopay any time from the Billing page. A month already paid for runs to its end and isn&apos;t refunded in part.
          If we charged you by mistake, we refund it in full within 5–7 working days.
        </p>
      </section>
    </TextPage>
  );
}
