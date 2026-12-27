import { Table } from "@/components/admin/ui";
import { fmtWhen, leadsFrom, loadAccounts } from "@/lib/admin-data";
import { fetchAll } from "@/lib/parallel";
import { supabaseAdmin } from "@/lib/supabase/admin";

export default async function AdminAccounts() {
  const [shops, accounts] = await Promise.all([
    fetchAll<{ owner_id: string }>((a, b) => supabaseAdmin().from("shops").select("owner_id").order("id").range(a, b)),
    loadAccounts(),
  ]);
  const leads = leadsFrom(accounts, new Set(shops.map((s) => s.owner_id)));
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Sign-ups without a shop</h1>
        <p className="text-sm text-muted">
          People who created an account but never finished setting up a shop. Confirmed ones are worth a call; unconfirmed ones
          from odd email domains are usually bots.
        </p>
      </div>
      <section className="card overflow-hidden">
        <Table
          head={["Email", "Email confirmed", "Signed up"]}
          rows={leads.map((l) => [
            l.email,
            l.confirmed ? <span key="c" className="pill bg-mint text-brand-dark">yes</span> : <span key="c" className="pill bg-slate-100 text-muted">no</span>,
            fmtWhen(l.created_at),
          ])}
          empty="Everyone who signed up has a shop."
        />
      </section>
    </div>
  );
}
