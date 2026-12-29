import type { Metadata } from "next";
import { MailLink, PhoneLink, TextPage } from "@/components/Site";
import { BUSINESS, FILE_RETENTION_HOURS, READY_RETENTION_HOURS } from "@/lib/config";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "What Xero by Fndora collects, who sees your documents, and when they are deleted.",
  alternates: { canonical: "/privacy" },
};

export default function Privacy() {
  return (
    <TextPage
      title="Privacy policy"
      updated="29 December 2026"
      intro={`This policy explains how ${BUSINESS.legalName} (“we”) handles your information on xero.fndora.com, in line with India’s Digital Personal Data Protection Act, 2023 and the Information Technology Act, 2000.`}
    >
      <section>
        <h2>1. What we collect and why</h2>
        <ul>
          <li><b>Files you upload:</b> only to print your order.</li>
          <li><b>Name and mobile number:</b> so the shop can call out your order and reach you.</li>
          <li><b>Order details:</b> pages, options, price, payment method and status, and any note you write, to complete and account for the order.</li>
          <li>
            <b>Location, if you allow it:</b> your approximate position (to about 100 metres) is sent to our server to sort shops by distance. We don&apos;t
            save it with your name or order.
          </li>
          <li><b>Shop owners:</b> name, email, password (stored only in scrambled form), phone, shop address, UPI ID, prices and bills, to run the shop&apos;s account.</li>
          <li><b>Technical data:</b> our hosting providers keep short-term logs, such as IP address and browser type, for security.</li>
        </ul>
        <p>We never ask for or store your UPI PIN, card number, CVV or OTP.</p>
      </section>
      <section>
        <h2>2. How long we keep it</h2>
        <ul>
          <li>
            <b>Your files</b> are deleted when you tap &ldquo;COLLECTED&rdquo;, {READY_RETENTION_HOURS} hours after your prints are marked ready, or{" "}
            {FILE_RETENTION_HOURS} hours after you order, whichever comes first. This can take up to an hour more.
          </li>
          <li><b>Files you uploaded without ordering</b> are deleted within a few hours.</li>
          <li><b>Order and billing records</b>, without the files, are kept for as long as accounting and tax law requires.</li>
        </ul>
      </section>
      <section>
        <h2>3. Who we share it with</h2>
        <p>We don&apos;t sell your data or use it for advertising. We share only what is needed with:</p>
        <ul>
          <li><b>The shop you choose:</b> your files, name, mobile number and order.</li>
          <li>
            <b>Companies that run our website:</b> Supabase (database and file storage) and Vercel (website hosting). Their servers for Xero are in
            the European Union, so your data is processed outside India.
          </li>
          <li><b>Payment companies:</b> if you pay online, an authorised payment gateway receives the details needed to process the payment.</li>
          <li><b>Openverse:</b> only the words you type, if you use our image search.</li>
          <li><b>Authorities:</b> when the law requires it.</li>
        </ul>
      </section>
      <section>
        <h2>4. How we protect it</h2>
        <ul>
          <li>Connections to the website are encrypted (HTTPS).</li>
          <li>Files are in private storage. Only the shop you ordered from can open them.</li>
          <li>Each order page has its own secret link. Please don&apos;t share it.</li>
          <li>Shops can see only their own orders. If a data breach affects you, we will inform you and the authorities as the law requires.</li>
        </ul>
        <p>Once a shop prints your document, please also ask the shop to destroy any wrong or extra prints.</p>
      </section>
      <section>
        <h2>5. Your rights</h2>
        <p>
          You can ask us what data we hold about you, have it corrected or erased, withdraw your consent, name someone to act for you, and complain
          about how we handled it. Email <MailLink /> from your own address or call <PhoneLink />. We may need to check it is you. If we don&apos;t resolve
          your complaint, you can approach the Data Protection Board of India.
        </p>
      </section>
      <section>
        <h2>6. Cookies</h2>
        <p>
          We use only what the website needs to work. Shop owners get a login cookie. On customers&apos; phones, the browser remembers your name, number and
          latest orders so you don&apos;t have to type them again. We use no advertising or tracking cookies. If you pay online, the payment company may
          set its own. You can clear all of these in your browser settings; shop owners will then need to log in again.
        </p>
      </section>
      <section>
        <h2>7. Children</h2>
        <p>If you are under 18, please ask a parent or guardian to order for you.</p>
      </section>
      <section>
        <h2>8. Changes to this policy</h2>
        <p>
          If we change this policy, we post it here with a new date. For important changes we also show a notice on the website, and email shop owners,
          before the change applies.
        </p>
      </section>
      <section>
        <h2>9. Grievance officer</h2>
        <p>
          {BUSINESS.operator}, {BUSINESS.legalName}, {BUSINESS.address}. <MailLink />, <PhoneLink />.
        </p>
      </section>
    </TextPage>
  );
}
