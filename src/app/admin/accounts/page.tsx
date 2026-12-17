import { Table } from "@/components/admin/ui";
import { fmtWhen, loadLeads } from "@/lib/admin-data";
import { supabaseAdmin } from "@/lib/supabase/admin";

export default async function AdminAccounts() {
  const { data: shops } = await supabaseAdmin().from("shops").select("owner_id");
  const leads = await loadLeads(new Set((shops ?? []).map((s) => s.owner_id)));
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
