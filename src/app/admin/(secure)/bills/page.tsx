import Link from "next/link";
import { Kpi, Table } from "@/components/admin/ui";
import { fmtWhen, loadAdminData } from "@/lib/admin-data";
import { invoiceLabel } from "@/lib/billing-shared";
import { rupees, round2 } from "@/lib/pricing";
import { runBilling, settleInvoice } from "@/app/admin/actions";

const FILTERS = [
  ["open", "To collect"],
  ["overdue", "Overdue"],
  ["paid", "Paid"],
  ["carried", "Rolled over"],
  ["waived", "Waived"],
  ["all", "All"],
] as const;

export default async function AdminBills({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const f = (await searchParams).f ?? "open";
  const data = await loadAdminData();
  const now = Date.now();
  const isLate = (i: (typeof data.invoices)[number]) => i.status === "open" && !!i.due_at && new Date(i.due_at).getTime() < now;
  const list = data.invoices.filter((i) =>
    f === "all" ? true : f === "overdue" ? isLate(i) : i.status === f
  );
  const names = new Map(data.shops.map((s) => [s.id, s.name]));
  const shopName = (id: string) => names.get(id) ?? "—";
  const sum = (xs: typeof data.invoices) => round2(xs.reduce((a, i) => a + i.amount, 0));
  const monthStart = new Date(Date.now() - 30 * 86400000).toISOString();

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Bills</h1>
          <p className="text-sm text-muted">5% bills go out every Monday, ₹1,999 bills on the 1st. Shops get 3 days to pay.</p>
        </div>
        <form action={runBilling}>
          <button className="btn-ghost h-9 text-sm">Run billing now</button>
        </form>
      </div>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi dark label="Collected (30 days)" value={rupees(sum(data.invoices.filter((i) => i.status === "paid" && (i.paid_at ?? "") >= monthStart)))} />
        <Kpi label="Collected (all time)" value={rupees(sum(data.invoices.filter((i) => i.status === "paid")))} />
        <Kpi label="To collect" value={rupees(sum(data.invoices.filter((i) => i.status === "open")))} sub={`${data.invoices.filter((i) => i.status === "open").length} bills`} />
        <Kpi
          label="Overdue"
          value={rupees(sum(data.invoices.filter(isLate)))}
          sub={`${new Set(data.invoices.filter(isLate).map((i) => i.shop_id)).size} shops paused`}
          warn={data.invoices.some(isLate)}
        />
      </section>

      <div className="inline-flex flex-wrap rounded-xl bg-white border border-line p-1">
        {FILTERS.map(([k, l]) => (
          <Link key={k} href={`/admin/bills?f=${k}`} className={`h-8 px-3 grid place-items-center rounded-lg text-sm font-medium ${f === k ? "bg-ink text-white" : "text-ink-2"}`}>
            {l}
          </Link>
        ))}
      </div>

      <section className="card overflow-hidden">
        <Table
          head={["Shop", "Bill", "Orders", "Amount", "Status", "Due / paid", ""]}
          rows={list.map((i) => [
            <Link key="s" href={`/admin/shops/${i.shop_id}`} className="font-medium hover:underline">
              {shopName(i.shop_id)}
            </Link>,
            invoiceLabel(i),
            i.plan === "commission" ? `${i.orders_count} · ${rupees(i.order_value)}` : "—",
            <b key="a">{rupees(i.amount)}</b>,
            isLate(i) ? <span key="p" className="pill bg-[#fef2f2] text-danger">overdue · paused</span> : i.status,
            i.status === "paid" ? `paid ${fmtWhen(i.paid_at)}` : i.due_at ? `due ${fmtWhen(i.due_at)}` : "—",
            i.status === "open" ? (
              <form key="f" action={settleInvoice} className="flex gap-1.5">
                <input type="hidden" name="invoice_id" value={i.id} />
                <button name="action" value="paid" className="btn-dark h-8 px-2.5 text-xs">Mark paid</button>
                <button name="action" value="waive" className="btn-ghost h-8 px-2.5 text-xs">Waive</button>
                {i.razorpay_link_url && (
                  <a href={i.razorpay_link_url} target="_blank" rel="noreferrer" className="btn-ghost h-8 px-2.5 text-xs">Link</a>
                )}
              </form>
            ) : (
              ""
            ),
          ])}
          empty="No bills here."
        />
      </section>
    </div>
  );
}
