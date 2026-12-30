import type { Metadata } from "next";
import Link from "next/link";
import { TextPage } from "@/components/Site";
import { BUSINESS, COMMISSION_PCT, FREE_DAYS, MONTHLY_PLAN_PRICE } from "@/lib/config";
import { rupees } from "@/lib/pricing";

export const metadata: Metadata = {
  title: "About us",
  description: "Xero by Fndora lets you send documents to a nearby print shop, see the price, and collect your prints without waiting in line.",
  alternates: { canonical: "/about" },
};

export default function About() {
  return (
    <TextPage title="About us" intro="Xero helps people print at a nearby shop without waiting in line or sending files on WhatsApp.">
      <section>
        <h2>What we do</h2>
        <p>
          Xero is a website that connects customers with local print and photocopy shops. You choose a shop, add your files, pick how they should be
          printed and see the price before you order. The shop prints them, and you collect them at the counter.
        </p>
      </section>
      <section>
        <h2>What you can order</h2>
        <p>
          Black and white and colour prints, lamination, spiral and other binding, photo prints, scanning, ID cards and more. Each shop chooses what
          it offers and sets its own prices. See the full list on <Link href="/services" className="text-brand-dark underline">Services &amp; prices</Link>.
        </p>
      </section>
      <section>
        <h2>How it works</h2>
        <ul>
          <li>A print shop signs up, sets its prices and puts its Xero QR code on the counter.</li>
          <li>A customer opens the shop&apos;s page, uploads files, picks the print options and sees the total.</li>
          <li>The customer pays the shop, and the shop prints the order.</li>
          <li>The customer collects the prints at the counter. Xero doesn&apos;t deliver.</li>
        </ul>
        <p>
          The shop does the printing. Xero provides the website, the ordering page and the queue. See{" "}
          <Link href="/partner-shops" className="text-brand-dark underline">the shops where we are testing it</Link>.
        </p>
      </section>
      <section>
        <h2>How payments work</h2>
        <p>
          Today customers pay the shop directly, to the shop&apos;s own UPI ID or in cash. That money doesn&apos;t pass through Xero. We earn only from the fee
          that shops pay us.
        </p>
      </section>
      <section>
        <h2>Your files stay private</h2>
        <p>
          Only the shop you choose can open your files, and they are deleted automatically once you have your prints. Read how in our{" "}
          <Link href="/privacy" className="text-brand-dark underline">privacy policy</Link>.
        </p>
      </section>
      <section>
        <h2>For shop owners</h2>
        <p>
          Shops get an ordering page, a QR code for the counter, a live queue and one PRINT button per customer. It is free for {FREE_DAYS} days. After that the
          shop pays either {COMMISSION_PCT}% of each order or {rupees(MONTHLY_PLAN_PRICE)} a month. Customers never pay us a fee.
        </p>
      </section>
      <section>
        <h2>Who runs Xero</h2>
        <p>
          Xero is a product of {BUSINESS.legalName}, a sole proprietorship in Hyderabad owned by {BUSINESS.operator} and registered as a micro
          enterprise (Udyam Registration No. {BUSINESS.udyam}). It is not connected with Xero Limited, the accounting software company, or with Xerox
          Corporation.
        </p>
      </section>
    </TextPage>
  );
}
