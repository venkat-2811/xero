import Link from "next/link";
import { AlertTriangle, ArrowRight, Hourglass, MapPinOff, Moon, Plus, Tags, UserX } from "lucide-react";
import { H, Kpi, Row, Section, StatusPill, Table } from "@/components/admin/ui";
import { computeShopStats, dailySeries, fmtWhen, leadsFrom, loadAccounts, loadAdminData } from "@/lib/admin-data";
import { rupees, round2 } from "@/lib/pricing";
import { invoiceLabel } from "@/lib/billing-shared";

const DAY = 86400000;

export default async function AdminOverview() {
  const [data, accounts] = await Promise.all([loadAdminData({ latest: 15 }), loadAccounts()]);
  const stats = computeShopStats(data);
  const leads = leadsFrom(accounts, new Set(data.shops.map((s) => s.owner_id)));
  const n = data.numbers;
  const now = Date.now();
  const ago = (d: number) => new Date(now - d * DAY).toISOString();
  const within = (iso: string | null, d: number) => !!iso && iso >= ago(d);

  const paid = (d: number | null) =>
    round2(data.invoices.filter((i) => i.status === "paid" && (d == null || within(i.paid_at, d))).reduce((a, i) => a + i.amount, 0));
  const open = data.invoices.filter((i) => i.status === "open");
  const late = open.filter((i) => i.due_at && new Date(i.due_at).getTime() < now);
  const sum = (xs: typeof open) => round2(xs.reduce((a, i) => a + i.amount, 0));
  const unbilled = round2(stats.reduce((a, s) => a + s.unbilledFee, 0));

  const series = dailySeries(data, 30);
  const max = Math.max(1, ...series.map((d) => d.orders));
  const names = new Map(data.shops.map((s) => [s.id, s.name]));
  const shopName = (id: string) => names.get(id) ?? "—";
  const quiet = stats.filter((s) => !s.lastOrderAt || s.lastOrderAt < ago(7));
  const free = stats.filter((s) => s.freeLeft > 0);
  const past = stats.filter((s) => s.freeLeft === 0);
  const endingSoon = free.filter((s) => s.freeLeft <= 2);
  const gone = past.filter((s) => !s.lastOrderAt || s.lastOrderAt < ago(7));
  const noPlan = stats.filter((s) => s.noPlan);
  const noPrices = data.shops.filter((s) => !data.pricedShops.has(s.id));
  const noLocation = data.shops.filter((s) => s.lat == null);

  return (
    <>
      <H
        title="Overview"
        sub="Everything happening on Xero."
        right={
          <Link href="/admin/shops/new" className="btn-primary h-10 text-sm">
            <Plus size={16} /> Add shop
          </Link>
        }
      />

      <Section title="Shops">
        <Kpi label="Total shops" value={String(data.shops.length)} sub={`${data.shops.filter((s) => within(s.created_at, 7)).length} joined this week`} />
        <Kpi label="Open now" value={String(stats.filter((s) => s.status === "open").length)} />
        <Kpi label="Paused" value={String(stats.filter((s) => s.status === "paused").length)} sub="bill overdue or no plan" warn={stats.some((s) => s.status === "paused")} />
        <Kpi label="On ₹1,999/month" value={String(stats.filter((s) => s.plan === "monthly").length)} sub={`${stats.filter((s) => !s.plan).length} not chosen yet`} />
      </Section>

      <Section title="Free plan (first 7 days)">
        <Kpi label="In free plan" value={String(free.length)} sub={free.length ? `${endingSoon.length} ending in 2 days` : undefined} />
        <Kpi label="Past free plan" value={String(past.length)} sub="their chosen plan has started" />
        <Kpi label="Paid Xero at least once" value={String(past.filter((s) => s.paidToXero > 0).length)} sub={`of ${past.length} past free`} />
        <Kpi label="Stopped using after free" value={String(gone.length)} sub="past free, no orders in 7 days" warn={gone.length > 0} />
      </Section>

      <Section title="Orders & prints">
        <Kpi label="Orders today" value={String(n.orders_1)} sub={`${n.orders_7} in 7 days · ${n.orders_30} in 30 days`} />
        <Kpi label="Pages printed" value={n.pages_30.toLocaleString("en-IN")} sub={`last 30 days · ${n.pages_1} today`} />
        <Kpi label="Order value" value={rupees(round2(n.value_30))} sub={`last 30 days · ${rupees(round2(n.value_1))} today`} />
        <Kpi label="In queues right now" value={String(stats.reduce((a, s) => a + s.activeNow, 0))} />
      </Section>

      <Section title="Money to Xero">
        <Kpi dark label="Collected" value={rupees(paid(30))} sub={`last 30 days · ${rupees(paid(null))} all time`} />
        <Kpi label="Pending bills" value={rupees(sum(open))} sub={`${open.length} bill${open.length === 1 ? "" : "s"}`} />
        <Kpi label="Overdue" value={rupees(sum(late))} sub={late.length ? `${late.length} shop${late.length === 1 ? "" : "s"} paused` : "nothing overdue"} warn={late.length > 0} />
        <Kpi label="Not billed yet" value={rupees(unbilled)} sub="5% fees since Monday" />
      </Section>

      <section className="card p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-ink-2">Orders per day · last 30 days</h2>
          <span className="text-xs text-muted">{series.reduce((a, d) => a + d.orders, 0)} orders</span>
        </div>
        <div className="mt-4 flex items-end gap-[3px] h-28">
          {series.map((d) => (
            <div
              key={d.day}
              className={`flex-1 rounded-t ${d.orders ? "bg-brand/80" : "bg-line"}`}
              style={{ height: `${Math.max(3, (d.orders / max) * 100)}%` }}
              title={`${d.day}: ${d.orders} orders · ${d.pages} pages · ${rupees(Math.round(d.value))}`}
            />
          ))}
        </div>
        <div className="mt-1 flex justify-between text-[10px] text-muted">
          <span>{series[0].day.slice(5)}</span>
          <span>today</span>
        </div>
      </section>

      {(late.length > 0 || noPlan.length > 0 || noPrices.length > 0 || endingSoon.length > 0 || noLocation.length > 0 || quiet.length > 0 || leads.length > 0) && (
        <section className="card p-4">
          <h2 className="text-sm font-semibold text-ink-2">Needs attention</h2>
          <ul className="mt-2 divide-y divide-line text-sm">
            {late.map((b) => (
              <Row key={b.id} icon={<AlertTriangle size={16} className="text-danger" />} href={`/admin/shops/${b.shop_id}`}>
                <b>{shopName(b.shop_id)}</b> owes <b>{rupees(b.amount)}</b> ({invoiceLabel(b)}), overdue, so new orders are paused
              </Row>
            ))}
            {noPlan.map((s) => (
              <Row key={s.shop.id} icon={<AlertTriangle size={16} className="text-danger" />} href={`/admin/shops/${s.shop.id}`}>
                <b>{s.shop.name}</b>&apos;s trial is over and no plan is chosen, so new orders are off · call {s.shop.owner_name} ({s.shop.phone})
              </Row>
            ))}
            {noPrices.map((s) => (
              <Row key={s.id} icon={<Tags size={16} className="text-warn" />} href={`/admin/shops/${s.id}`}>
                <b>{s.name}</b> hasn&apos;t set print prices, so customers can&apos;t order · call {s.owner_name} ({s.phone})
              </Row>
            ))}
            {endingSoon.map((s) => (
              <Row key={s.shop.id} icon={<Hourglass size={16} className="text-warn" />} href={`/admin/shops/${s.shop.id}`}>
                <b>{s.shop.name}</b>&apos;s free plan ends {s.freeLeft === 1 ? "today" : "tomorrow"} · {s.orders} order{s.orders === 1 ? "" : "s"} so far · call{" "}
                {s.shop.owner_name} ({s.shop.phone})
              </Row>
            ))}
            {noLocation.map((s) => (
              <Row key={s.id} icon={<MapPinOff size={16} className="text-warn" />} href={`/admin/shops/${s.id}`}>
                <b>{s.name}</b> has no location saved, so it won&apos;t show in &quot;shops near me&quot;
              </Row>
            ))}
            {quiet.slice(0, 8).map((s) => (
              <Row key={s.shop.id} icon={<Moon size={16} className="text-muted" />} href={`/admin/shops/${s.shop.id}`}>
                <b>{s.shop.name}</b> {s.lastOrderAt ? `has had no orders since ${fmtWhen(s.lastOrderAt)}` : "hasn't had an order yet"} · call{" "}
                {s.shop.owner_name} ({s.shop.phone})
              </Row>
            ))}
            {leads.length > 0 && (
              <Row icon={<UserX size={16} className="text-muted" />} href="/admin/accounts">
                <b>{leads.length}</b> sign-up{leads.length > 1 ? "s" : ""} without a shop
              </Row>
            )}
          </ul>
        </section>
      )}

      <section>
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-sm font-semibold text-ink-2">Shops</h2>
          <Link href="/admin/shops" className="text-sm text-brand font-medium inline-flex items-center gap-1">
            All shops <ArrowRight size={14} />
          </Link>
        </div>
        <div className="card overflow-hidden">
          <Table
            head={["Shop", "Area", "Orders", "Pages", "Order value", "Paid to Xero", "Pending"]}
            rows={[...stats]
              .sort((a, b) => b.orderValue - a.orderValue)
              .slice(0, 10)
              .map((s) => [
                <Link key="n" href={`/admin/shops/${s.shop.id}`} className="font-medium hover:underline">
                  {s.shop.name}
                </Link>,
                s.shop.area || s.shop.city,
                s.orders,
                s.pages.toLocaleString("en-IN"),
                rupees(s.orderValue),
                rupees(s.paidToXero),
                s.pending ? <span className={s.overdue ? "text-danger font-semibold" : ""}>{rupees(s.pending)}</span> : "—",
              ])}
            empty="No shops yet."
          />
        </div>
      </section>

      <section>
        <h2 className="text-sm font-semibold text-ink-2 mb-2">Latest orders</h2>
        <div className="card overflow-hidden">
          <Table
            head={["When", "Shop", "Customer", "Pages", "Amount", "Paid by", "Status"]}
            rows={data.orders.map((o) => [
              fmtWhen(o.submitted_at),
              <Link key="s" href={`/admin/shops/${o.shop_id}`} className="hover:underline">
                {shopName(o.shop_id)}
              </Link>,
              o.customer_name ?? "—",
              o.pages || (o.services ? `${o.services} service` : "—"),
              rupees(o.total),
              o.payment_method === "counter" ? "Cash" : o.payment_method === "online" ? "Online" : "UPI",
              <StatusPill key="st" status={o.status} />,
            ])}
            empty="No orders yet."
          />
        </div>
      </section>
    </>
  );
}
