import { Logo } from "@/components/Logo";
import { AdminNav } from "@/components/admin/AdminNav";
import { requireAdmin } from "@/lib/admin-data";
import { payoutMode, razorpayConfigured } from "@/lib/razorpay";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin", robots: { index: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const email = await requireAdmin();
  return (
    <div className="min-h-dvh bg-paper">
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-line">
        <div className="mx-auto max-w-7xl px-4 py-2 flex flex-wrap items-center gap-x-6 gap-y-2">
          <Logo size={26} href="/admin" tag="admin" />
          <AdminNav />
          <div className="ml-auto flex items-center gap-3 text-xs">
            <span className={`pill ${razorpayConfigured() ? "bg-mint text-brand-dark" : "bg-warn-bg text-warn"}`}>
              {razorpayConfigured() ? `Razorpay on · ${payoutMode()}` : "Razorpay off"}
            </span>
            <span className="text-muted hidden sm:inline">{email}</span>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6">{children}</main>
    </div>
  );
}
