import Link from "next/link";
import { Logo } from "@/components/Logo";
import { BUSINESS } from "@/lib/config";

const LINKS = [
  ["/services", "Services & prices"],
  ["/partner-shops", "Shops on Xero"],
  ["/about", "About us"],
  ["/contact", "Contact us"],
  ["/terms", "Terms & conditions"],
  ["/privacy", "Privacy policy"],
  ["/refunds", "Refunds & cancellations"],
] as const;

export function SiteHeader() {
  return (
    <header className="bg-white border-b border-line">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <Logo />
        <nav className="flex items-center gap-4 sm:gap-6 text-sm font-medium text-ink-2">
          <Link href="/services" className="hover:text-ink">Services</Link>
          <Link href="/about" className="hidden sm:block hover:text-ink">About</Link>
          <Link href="/contact" className="hidden sm:block hover:text-ink">Contact</Link>
          <Link href="/shops" className="btn-primary h-9 px-3 text-sm">Find a shop</Link>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-white">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 py-8 grid gap-6 sm:grid-cols-2 text-sm text-muted">
        <div className="space-y-1">
          <p className="font-semibold text-ink">{BUSINESS.name}</p>
          <p>
            Run by {BUSINESS.legalName}, proprietor {BUSINESS.operator}
          </p>
          <p>{BUSINESS.address}</p>
          <p>
            <a className="hover:text-ink" href={`tel:${BUSINESS.phone.replace(/\s/g, "")}`}>{BUSINESS.phone}</a> ·{" "}
            <a className="hover:text-ink [overflow-wrap:anywhere]" href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a>
          </p>
        </div>
        <nav className="grid grid-cols-2 gap-x-6 gap-y-2 content-start">
          {LINKS.map(([href, label]) => (
            <Link key={href} href={href} className="hover:text-ink">{label}</Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}

/** Plain reading page: about, contact and the policies. */
export function TextPage({ title, updated, intro, children }: { title: string; updated?: string; intro?: string; children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-paper flex flex-col">
      <SiteHeader />
      <main className="flex-1 mx-auto w-full max-w-3xl px-4 sm:px-6 py-10 space-y-8 text-[15px] leading-relaxed text-ink-2 [&_h2]:text-ink [&_h2]:text-xl [&_h2]:font-bold [&_h2]:mb-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1.5 [&_section_p+p]:mt-2 [&_section_ul+p]:mt-2 [&_section_p+ul]:mt-2">
        <div>
          <h1 className="text-3xl sm:text-4xl font-bold text-ink">{title}</h1>
          {updated && <p className="text-sm text-muted mt-1">Last updated {updated}</p>}
          {intro && <p className="mt-3 text-base">{intro}</p>}
        </div>
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}

export function MailLink() {
  return <a className="text-brand-dark underline [overflow-wrap:anywhere]" href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a>;
}
export function PhoneLink() {
  return <a className="text-brand-dark underline" href={`tel:${BUSINESS.phone.replace(/\s/g, "")}`}>{BUSINESS.phone}</a>;
}
