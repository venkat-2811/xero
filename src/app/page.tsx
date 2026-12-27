import Link from "next/link";
import { ArrowRight, MapPin, QrCode, ShieldCheck, Store, Ticket, Upload, Wallet, Zap } from "lucide-react";
import { Logo } from "@/components/Logo";

export default function Home() {
  return (
    <main className="min-h-dvh bg-[linear-gradient(180deg,#f0fdf4_0%,#fff_420px)]">
      <header className="mx-auto max-w-5xl px-4 sm:px-6 h-16 flex items-center justify-between">
        <Logo />
        <Link href="/owner/login" className="text-sm font-medium text-ink-2 hover:text-ink">
          Shop login
        </Link>
      </header>

      <section className="mx-auto max-w-3xl px-4 sm:px-6 pt-10 sm:pt-16 pb-12 text-center">
        <span className="pill bg-white border border-line text-ink-2 shadow-sm">
          <ShieldCheck size={14} className="text-brand" /> Files auto-delete after printing
        </span>
        <h1 className="mt-5 text-[44px] leading-[1.02] sm:text-7xl font-bold text-ink">
          Scan. Print. <span className="text-brand">Go.</span>
        </h1>
        <p className="mt-5 text-lg text-muted max-w-xl mx-auto">
          No more WhatsApp-ing files to the shop. Add your files, pay, see your place in the live queue — and walk out
          with your prints.
        </p>

        <div className="mt-9 grid sm:grid-cols-2 gap-3 max-w-xl mx-auto text-left">
          <Link
            href="/shops"
            className="group rounded-2xl bg-brand text-white p-5 flex items-center gap-4 shadow-[0_14px_30px_-12px_rgba(22,163,74,.7)] hover:bg-brand-dark transition"
          >
            <span className="grid place-items-center size-11 rounded-xl bg-white/15">
              <MapPin size={22} />
            </span>
            <span className="flex-1">
              <span className="block text-xs/4 opacity-85">I want to print</span>
              <span className="block font-display text-lg font-semibold">Find a shop near me</span>
            </span>
            <ArrowRight className="transition group-hover:translate-x-1" />
          </Link>
          <Link
            href="/owner/signup"
            className="group rounded-2xl bg-white border border-line p-5 flex items-center gap-4 shadow-[var(--shadow-soft)] hover:border-ink/20 transition"
          >
            <span className="grid place-items-center size-11 rounded-xl bg-mint text-brand-dark">
              <Store size={22} />
            </span>
            <span className="flex-1">
              <span className="block text-xs/4 text-muted">I own a xerox shop</span>
              <span className="block font-display text-lg font-semibold text-ink">Join free</span>
            </span>
            <ArrowRight className="text-ink-2 transition group-hover:translate-x-1" />
          </Link>
        </div>
        <p className="mt-4 text-sm text-muted">
          Already inside a shop? Just scan the <b className="text-ink">Xero QR</b> on the counter.
        </p>
      </section>

      <section className="mx-auto max-w-5xl px-4 sm:px-6 pb-16">
        <div className="grid sm:grid-cols-4 gap-3">
          {[
            { icon: QrCode, t: "Scan the shop QR", d: "Or pick a shop near you and order from home." },
            { icon: Upload, t: "Add anything", d: "PDFs, photos, files shared from WhatsApp, ID cards. Choose colour page by page." },
            { icon: Wallet, t: "Pay", d: "Price shown upfront. Pay the shop by UPI, or cash at the counter." },
            { icon: Ticket, t: "Watch the live queue", d: "See how many are ahead of you. Collect when it's ready." },
          ].map(({ icon: Icon, t, d }, i) => (
            <div key={t} className="card p-5">
              <div className="flex items-center gap-2 text-brand">
                <Icon size={20} />
                <span className="text-xs font-semibold text-muted">STEP {i + 1}</span>
              </div>
              <h3 className="mt-3 font-semibold text-ink">{t}</h3>
              <p className="mt-1 text-sm text-muted">{d}</p>
            </div>
          ))}
        </div>

        <div className="mt-6 rounded-3xl bg-ink text-white p-7 sm:p-10 grid sm:grid-cols-[1.3fr_1fr] gap-8 items-center">
          <div>
            <span className="pill bg-white/10 text-brand-2">For shop owners</span>
            <h2 className="mt-3 text-3xl sm:text-4xl font-bold">Free for 7 days. Then 5% per order, or ₹1,999 a month.</h2>
            <p className="mt-3 text-slate-300">
              Set your own prices for prints, lamination, binding and more. Customers pay you directly. You pay Xero only
              for what you print, or one flat monthly price. No phone full of WhatsApp files, no mixed-up jobs.
            </p>
            <Link href="/owner/signup" className="btn-primary btn-lg mt-6">
              Set up my shop in 3 minutes <ArrowRight size={18} />
            </Link>
          </div>
          <ul className="space-y-3 text-[15px]">
            {[
              "No hardware. Works on the PC you already print from",
              "One PRINT button per customer — never mix up jobs",
              "Customer files deleted automatically, so you never store their Aadhaar",
              "Live earnings tracker — every payment, who, when, how much",
            ].map((x) => (
              <li key={x} className="flex gap-3">
                <Zap size={18} className="text-brand-2 shrink-0 mt-0.5" />
                <span className="text-slate-200">{x}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <footer className="border-t border-line py-6 text-center text-sm text-muted space-y-2">
        <p>Xero · a Fndora product · Made in Hyderabad</p>
        <p className="flex justify-center gap-4">
          <a href="/policies#terms" className="hover:text-ink">Terms</a>
          <a href="/policies#privacy" className="hover:text-ink">Privacy</a>
          <a href="/policies#refunds" className="hover:text-ink">Refunds</a>
          <a href="/policies#contact" className="hover:text-ink">Contact</a>
        </p>
      </footer>
    </main>
  );
}
