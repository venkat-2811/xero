import { Logo } from "@/components/Logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-dvh grid lg:grid-cols-2">
      <div className="flex flex-col px-5 sm:px-10 py-6">
        <Logo tag="for shops" />
        <div className="flex-1 grid place-items-center py-10">
          <div className="w-full max-w-sm">{children}</div>
        </div>
      </div>
      <aside className="hidden lg:flex flex-col justify-end bg-ink text-white p-12 relative overflow-hidden">
        <div className="absolute -right-24 -top-24 size-96 rounded-full bg-brand/20 blur-3xl" />
        <div className="relative">
          <p className="font-display text-5xl font-bold leading-tight">
            A queue, not a<br />
            <span className="text-brand-2">WhatsApp mess.</span>
          </p>
          <p className="mt-4 text-slate-300 max-w-md">
            Customers scan, upload and pay online. You see a clean list with a PRINT button for each person. Files
            delete themselves after.
          </p>
          <div className="mt-8 grid grid-cols-3 gap-3 max-w-md">
            {[
              ["₹0", "to join"],
              ["5% / ₹1,999", "your choice"],
              ["0", "files kept"],
            ].map(([a, b]) => (
              <div key={b} className="rounded-2xl bg-white/5 border border-white/10 p-4">
                <p className="font-display text-2xl font-bold text-brand-2">{a}</p>
                <p className="text-sm text-slate-300">{b}</p>
              </div>
            ))}
          </div>
        </div>
      </aside>
    </main>
  );
}
