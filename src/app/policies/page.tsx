import type { Metadata } from "next";
import Link from "next/link";
import { TextPage } from "@/components/Site";

export const metadata: Metadata = { title: "Policies", alternates: { canonical: "/policies" } };

export default function Policies() {
  return (
    <TextPage title="Policies">
      <ul className="!list-none !pl-0 grid gap-3">
        {[
          ["/terms", "Terms & conditions", "Rules for customers and shops, and the law that applies"],
          ["/privacy", "Privacy policy", "What we collect, who sees your files and when they're deleted"],
          ["/refunds", "Refund & cancellation policy", "How to cancel, and when refunds are paid"],
          ["/contact", "Contact us", "Phone, email and address"],
        ].map(([href, t, d]) => (
          <li key={href}>
            <Link href={href} className="card block p-4 hover:border-ink/20">
              <span className="block font-semibold text-ink">{t}</span>
              <span className="block text-sm text-muted">{d}</span>
            </Link>
          </li>
        ))}
      </ul>
    </TextPage>
  );
}
