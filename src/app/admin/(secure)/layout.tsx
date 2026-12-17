import { Logo } from "@/components/Logo";
import { AdminNav } from "@/components/admin/AdminNav";
import { requireAdmin } from "@/lib/admin-data";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin", robots: { index: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const email = await requireAdmin();
  return (
    <div className="min-h-dvh bg-paper">
      <header className="bg-white border-b border-line">
        <div className="mx-auto max-w-6xl px-4 h-14 flex items-center">
          <Logo size={26} href="/admin" tag="admin" />
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-4 py-6 grid gap-6 lg:grid-cols-[200px_minmax(0,1fr)]">
        <AdminNav email={email} />
        <main className="min-w-0 space-y-6">{children}</main>
      </div>
    </div>
  );
}
