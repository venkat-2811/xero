import Link from "next/link";
import { AlertTriangle, ArrowRight, MapPinOff, Moon, UserX } from "lucide-react";
import { RangeTabs } from "@/components/admin/AdminNav";
import { Kpi, Row, StatusPill, Table } from "@/components/admin/ui";
import { AdminMap } from "@/components/admin/AdminMap";
import { computeTotals, dailySeries, fmtWhen, loadAdminData, loadLeads, parseRange, rangeStart, RANGES } from "@/lib/admin-data";
import { rupees } from "@/lib/pricing";
import { addDays, invoiceLabel, istDate } from "@/lib/billing-shared";

export default async function AdminOverview({ searchParams }: { searchParams: Promise<{ r?: string }> }) {
  const r = parseRange((await searchParams).r);
  const since = rangeStart(r);
  const [data, all] = await Promise.all([loadAdminData({ since }), loadAdminData({ since: addDays(istDate(), -29) })]);
  const t = computeTotals(data, since);
  const leads = await loadLeads(new Set(data.shops.map((s) => s.owner_id)));
  const series = dailySeries(all.orders, 30);
  const maxDay = Math.max(1, ...series.map((d) => d.value));
  const rangeLabel = RANGES.find((x) => x.key === r)!.label.toLowerCase();

  const sevenAgo = new Date(Date.now() - 7 * 86400000).toISOString();
  const quiet = t.stats.filter((s) => !s.lastOrderAt || s.lastOrderAt < sevenAgo);
  const noLocation = data.shops.filter((s) => s.lat == null);
  const overdueBills = data.invoices.filter((i) => i.status === "open" && i.due_at && new Date(i.due_at) < new Date());
  const shopName = (id: string) => data.shops.find((s) => s.id === id)?.name ?? "—";

  const areas = new Map<string, { shops: number; orders: number; value: number; pages: number }>();
  for (const s of t.stats) {
    const k = s.shop.area?.trim() || "No area";
    const a = areas.get(k) ?? { shops: 0, orders: 0, value: 0, pages: 0 };
    a.shops++;
    a.orders += s.orders;
    a.value += s.orderValue;
    a.pages += s.pages;
    areas.set(k, a);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Overview</h1>
          <p className="text-sm text-muted">Everything happening on Xero, {rangeLabel}.</p>
        </div>
        <RangeTabs current={r} base="/admin" />
      </div>

      {/* Money */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi dark label="Collected by Xero" value={rupees(t.collected)} sub={`bills paid, ${rangeLabel}`} />
        <Kpi label="Pending bills" value={rupees(t.pending)} sub={t.overdue ? `${rupees(t.overdue)} overdue` : "nothing overdue"} warn={t.overdue > 0} />
        <Kpi label="Not billed yet" value={rupees(t.unbilled)} sub="5% fees since Monday" />
        <Kpi label="Order value through Xero" value={rupees(t.orderValue)} sub={`printed orders, ${rangeLabel}`} />
      </section>

      {/* Activity */}
      <section className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <Kpi label="Shops" value={String(t.shops)} sub={`${t.shopsNew} new · ${t.onMonthly} on ₹399`} />
        <Kpi label="Open now" value={String(t.shopsOpen)} sub={t.shopsPaused ? `${t.shopsPaused} paused` : "none paused"} warn={t.shopsPaused > 0} />
        <Kpi label="Orders" value={t.orders.toLocaleString("en-IN")} sub={`${t.printedOrders} printed · ${t.cancelled} cancelled`} />
        <Kpi label="Pages printed" value={t.pages.toLocaleString("en-IN")} sub={rangeLabel} />
        <Kpi label="In queues now" value={String(t.activeNow)} sub="waiting / printing / ready" />
        <Kpi label="Walk-in vs home" value={`${t.walkin} / ${t.remote}`} sub="orders by source" />
      </section>

      <section className="grid lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-4">
        <div className="card p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-sm">Order value per day · last 30 days</h2>
            <span className="text-xs text-muted">{rupees(series.reduce((a, d) => a + d.value, 0))} total</span>
          </div>
          <div className="mt-4 flex items-end gap-1 h-44">
            {series.map((d) => (
              <div key={d.day} className="flex-1 h-full flex flex-col justify-end items-center group min-w-0">
                <span className="text-[10px] text-ink-2 opacity-0 group-hover:opacity-100 whitespace-nowrap">
                  {rupees(Math.round(d.value))} · {d.orders}
                </span>
                <div
                  className={`w-full rounded-t ${d.value ? "bg-brand" : "bg-line"}`}
                  style={{ height: `${Math.max(2, (d.value / maxDay) * 100)}%` }}
                  title={`${d.day}: ${d.orders} orders, ${rupees(Math.round(d.value))}, ${d.pages} pages`}
                />
              </div>
            ))}
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-muted">
            <span>{series[0].day.slice(5)}</span>
            <span>{series[series.length - 1].day.slice(5)}</span>
          </div>
        </div>
        <div className="card p-3">
          <div className="flex items-center justify-between px-1 pb-2">
            <h2 className="font-semibold text-sm">Shop locations</h2>
            <span className="text-xs text-muted">{data.shops.length - noLocation.length} on map</span>
          </div>
          <AdminMap
            height={230}
            shops={t.stats
              .filter((s) => s.shop.lat != null && s.shop.lng != null)
              .map((s) => ({
                id: s.shop.id,
                name: s.shop.name,
                area: s.shop.area,
                lat: s.shop.lat!,
                lng: s.shop.lng!,
                status: s.status,
                orders: s.orders,
                value: s.orderValue,
              }))}
          />
        </div>
      </section>

      {/* Needs attention */}
      {(overdueBills.length > 0 || noLocation.length > 0 || quiet.length > 0 || leads.length > 0) && (
        <section className="card p-4">
          <h2 className="font-semibold text-sm">Needs attention</h2>
          <ul className="mt-2 divide-y divide-line text-sm">
            {overdueBills.map((b) => (
              <Row key={b.id} icon={<AlertTriangle size={16} className="text-danger" />} href={`/admin/shops/${b.shop_id}`}>
                <b>{shopName(b.shop_id)}</b> has an overdue bill of <b>{rupees(b.amount)}</b> ({invoiceLabel(b)}) · new orders paused
              </Row>
            ))}
            {noLocation.map((s) => (
              <Row key={s.id} icon={<MapPinOff size={16} className="text-warn" />} href={`/admin/shops/${s.id}`}>
                <b>{s.name}</b> has no location, so customers can&apos;t find it nearby
              </Row>
            ))}
            {quiet.slice(0, 8).map((s) => (
              <Row key={s.shop.id} icon={<Moon size={16} className="text-muted" />} href={`/admin/shops/${s.shop.id}`}>
                <b>{s.shop.name}</b> {s.lastOrderAt ? `has had no orders since ${fmtWhen(s.lastOrderAt)}` : "hasn't had an order yet"}{" "}
                · call {s.shop.owner_name} ({s.shop.phone})
              </Row>
            ))}
            {leads.length > 0 && (
              <Row icon={<UserX size={16} className="text-muted" />} href="/admin/accounts">
                <b>{leads.length}</b> account{leads.length > 1 ? "s" : ""} signed up without creating a shop (
                {leads.filter((l) => !l.confirmed).length} never confirmed their email)
              </Row>
            )}
          </ul>
        </section>
      )}

      <section className="grid lg:grid-cols-2 gap-4">
        {/* Top shops */}
        <div className="card overflow-hidden">
          <div className="p-4 flex items-center justify-between">
            <h2 className="font-semibold text-sm">Top shops · {rangeLabel}</h2>
            <Link href="/admin/shops" className="text-sm text-brand font-medium inline-flex items-center gap-1">
              All shops <ArrowRight size={14} />
            </Link>
          </div>
          <Table
            head={["Shop", "Orders", "Pages", "Value", "Pending"]}
            rows={[...t.stats]
              .sort((a, b) => b.orderValue - a.orderValue)
              .slice(0, 8)
              .map((s) => [
                <Link key="n" href={`/admin/shops/${s.shop.id}`} className="font-medium hover:underline">
                  {s.shop.name}
                  <span className="block text-xs text-muted font-normal">{s.shop.area}</span>
                </Link>,
                s.orders,
                s.pages.toLocaleString("en-IN"),
                rupees(s.orderValue),
                s.pending ? <span className={s.overdue ? "text-danger font-semibold" : ""}>{rupees(s.pending)}</span> : "—",
              ])}
            empty="No shops yet."
          />
        </div>

        {/* Areas */}
        <div className="card overflow-hidden">
          <h2 className="p-4 font-semibold text-sm">By area · {rangeLabel}</h2>
          <Table
            head={["Area", "Shops", "Orders", "Pages", "Value"]}
            rows={[...areas.entries()]
              .sort((a, b) => b[1].value - a[1].value)
              .map(([k, a]) => [k, a.shops, a.orders, a.pages.toLocaleString("en-IN"), rupees(a.value)])}
            empty="No shops yet."
          />
        </div>
      </section>

      {/* Recent orders */}
      <section className="card overflow-hidden">
        <h2 className="p-4 font-semibold text-sm">Latest orders across all shops</h2>
        <Table
          head={["When", "Shop", "Customer", "What", "Amount", "Paid by", "Status"]}
          rows={data.orders.slice(0, 25).map((o) => [
            fmtWhen(o.submitted_at),
            <Link key="s" href={`/admin/shops/${o.shop_id}`} className="hover:underline">
              {shopName(o.shop_id)}
            </Link>,
            o.customer_name ?? "—",
            `${o.files ? `${o.files} file${o.files > 1 ? "s" : ""} · ${o.pages}p` : ""}${o.files && o.services ? " + " : ""}${
              o.services ? `${o.services} service${o.services > 1 ? "s" : ""}` : ""
            }`,
            rupees(o.total),
            o.payment_method === "counter" ? "Cash" : o.payment_method === "online" ? "Online" : "UPI",
            <StatusPill key="st" status={o.status} />,
          ])}
          empty="No orders yet."
        />
      </section>
    </div>
  );
}

