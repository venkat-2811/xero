import type { Metadata } from "next";
import { MailLink, PhoneLink, TextPage } from "@/components/Site";
import { BUSINESS } from "@/lib/config";

export const metadata: Metadata = {
  title: "Contact us",
  description: "Phone, email and address of Xero by Fndora, Hyderabad.",
  alternates: { canonical: "/contact" },
};

export default function Contact() {
  const rows: [string, React.ReactNode][] = [
    ["Legal name", BUSINESS.legalName],
    ["Proprietor", BUSINESS.operator],
    ["Trade name", BUSINESS.name],
    ["Phone", <PhoneLink key="p" />],
    ["Email", <MailLink key="e" />],
    ["Business address", BUSINESS.address],
  ];
  return (
    <TextPage title="Contact us" intro="Questions about an order, a refund or your shop account? Call or email us.">
      <dl className="card divide-y divide-line">
        {rows.map(([k, v]) => (
          <div key={k} className="px-5 py-3.5 grid sm:grid-cols-[180px_1fr] gap-x-4">
            <dt className="text-sm text-muted">{k}</dt>
            <dd className="text-ink font-medium">{v}</dd>
          </div>
        ))}
      </dl>
      <section>
        <h2>About an order</h2>
        <p>
          For anything about your prints, the shop can help fastest. Its phone number is on your order page. If the shop can&apos;t solve it, send us your
          order number, the shop&apos;s name and your mobile number.
        </p>
      </section>
      <section>
        <h2>Complaints and privacy requests</h2>
        <p>
          Grievance officer: {BUSINESS.operator}, <MailLink />, <PhoneLink />. We acknowledge complaints within 48 hours and aim to resolve them within
          one month.
        </p>
      </section>
    </TextPage>
  );
}
