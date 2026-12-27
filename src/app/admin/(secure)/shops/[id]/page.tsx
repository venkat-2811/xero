import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink, MapPin, Phone } from "lucide-react";
import { Kpi, StatusPill, Table } from "@/components/admin/ui";
import { computeShopStats, dailySeries, fmtWhen, loadAdminData, loadOwner } from "@/lib/admin-data";
import { fmtDate, invoiceLabel, PLAN_NAME } from "@/lib/billing-shared";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { rupees } from "@/lib/pricing";
import { directionsUrl } from "@/lib/geo";
import { extendFree, linkAccount, settleInvoice } from "@/app/admin/actions";
import { LoginLink } from "@/components/admin/LoginLink";

export default async function AdminShop({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const data = await loadAdminData({ shopId: id, latest: 200 });
  const s = computeShopStats(data)[0];
  if (!s) notFound();
  const shop = s.shop;
  const [owner, { data: autopay }] = await Promise.all([
    loadOwner(shop.owner_id),
    supabaseAdmin().from("subscriptions").select("next_charge,ending").eq("shop_id", id).in("status", ["authenticated", "active", "pending"]).limit(1),
  ]);
  const series = dailySeries(data, 30);
  const maxDay = Math.max(1, ...series.map((d) => d.orders));
  const rangeLabel = "all time";

  return (
    <div className="space-y-5">
      <Link href="/admin/shops" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft size={15} /> All shops
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2 flex-wrap">
            {shop.name}
            <span
              className={`pill text-xs ${
                s.status === "open" ? "bg-mint text-brand-dark" : s.status === "paused" ? "bg-[#fef2f2] text-danger" : "bg-slate-100 text-muted"
              }`}
            >
              {s.status === "paused" ? (s.overdue ? "paused · overdue bill" : "paused · no plan chosen") : s.status}
            </span>
          </h1>
          <p className="text-sm text-muted mt-1">
            {shop.owner_name} ·{" "}
            <a href={`tel:${shop.phone}`} className="inline-flex items-center gap-1 hover:text-ink">
              <Phone size={13} /> {shop.phone}
            </a>{" "}
            · {owner?.email ?? "no email"} · joined {fmtWhen(shop.created_at)} · {s.plan ? PLAN_NAME[s.plan] : "plan not chosen yet"}
            {s.pendingPlan && ` → ${PLAN_NAME[s.pendingPlan.plan]} from ${fmtDate(s.pendingPlan.starts_on, { day: "numeric", month: "short" })}`}
          </p>
          <p className="text-sm text-muted flex items-center gap-1">
            <MapPin size={13} /> {shop.address}, {shop.area}, {shop.city}
            {shop.hours && ` · ${shop.hours}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={`/s/${shop.slug}?src=qr`} target="_blank" rel="noreferrer" className="btn-ghost h-9 text-sm">
            Order page <ExternalLink size={14} />
          </a>
          {shop.lat != null && shop.lng != null && (
            <a href={directionsUrl(shop.lat, shop.lng)} target="_blank" rel="noreferrer" className="btn-ghost h-9 text-sm">
              Directions <ExternalLink size={14} />
            </a>
          )}
        </div>
      </div>

      <section className="card p-4 flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex-1 min-w-[220px]">
          <p className="font-semibold">
            {s.freeLeft > 0 ? `Free plan · ${s.freeLeft} day${s.freeLeft > 1 ? "s" : ""} left` : "Free plan is over"}
          </p>
          <p className="text-sm text-muted">
            {s.plan ? PLAN_NAME[s.plan] : "Plan not chosen yet, billing"} {s.freeLeft > 0 ? "starts" : "started"} on{" "}
            {fmtDate(shop.billing_starts_on, { day: "numeric", month: "short", year: "numeric" })} · owner{" "}
            {owner?.lastLogin ? `last logged in ${fmtWhen(owner.lastLogin)}` : "hasn't logged in yet"}
          </p>
        </div>
        {autopay?.length ? (
          <span className="pill bg-mint text-brand-dark">
            Autopay {autopay[0].ending ? "ending" : `on · next ${fmtWhen(autopay[0].next_charge)}`}
          </span>
        ) : (
          <form action={extendFree}>
            <input type="hidden" name="shop_id" value={shop.id} />
            <button className="btn-ghost h-9 text-sm">Give 7 more free days</button>
          </form>
        )}
        <LoginLink shopId={shop.id} phone={shop.phone} shopName={shop.name} ownerName={shop.owner_name} />
      </section>

      <section className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Kpi dark label="Paid to Xero (all time)" value={rupees(s.paidToXero)} sub={`${rupees(s.billed)} billed in total`} />
        <Kpi label="Pending" value={rupees(s.pending)} sub={s.overdue ? `${rupees(s.overdue)} overdue` : "nothing overdue"} warn={s.overdue > 0} />
        <Kpi label="Fee this week (not billed)" value={rupees(s.unbilledFee)} sub={s.plan === "monthly" ? "on ₹1,999/month" : "billed next Monday"} />
        <Kpi label="Order value" value={rupees(s.orderValue)} sub={`printed, ${rangeLabel}`} />
        <Kpi label="Orders" value={String(s.orders)} sub={`${s.printedOrders} printed · ${s.cancelled} cancelled`} />
        <Kpi label="Pages printed" value={s.pages.toLocaleString("en-IN")} sub={rangeLabel} />
        <Kpi label="Cash vs online" value={`${s.cashOrders} / ${s.onlineOrders}`} sub="printed orders" />
        <Kpi label="In queue now" value={String(s.activeNow)} sub={`last order ${fmtWhen(s.lastOrderAt)}`} />
      </section>

      <section className="card p-4">
        <h2 className="text-sm font-semibold text-ink-2">Orders per day · last 30 days</h2>
        <div className="mt-4 flex items-end gap-[3px] h-28">
          {series.map((d) => (
            <div
              key={d.day}
              className={`flex-1 rounded-t ${d.orders ? "bg-brand/80" : "bg-line"}`}
              style={{ height: `${Math.max(3, (d.orders / maxDay) * 100)}%` }}
              title={`${d.day}: ${d.orders} orders · ${d.pages} pages · ${rupees(Math.round(d.value))}`}
            />
          ))}
        </div>
        {shop.lat == null && (
          <p className="mt-3 text-sm text-warn">No location saved. Ask the owner to press “Use my location” in Shop settings while at the shop.</p>
        )}
      </section>

      <section className="card overflow-hidden">
        <h2 className="p-4 text-sm font-semibold text-ink-2">Bills</h2>
        <Table
          head={["Period", "Orders", "Fee", "Carried in", "Amount", "Status", "Due / paid", ""]}
          rows={data.invoices.map((i) => {
            const late = i.status === "open" && i.due_at && new Date(i.due_at) < new Date();
            return [
              invoiceLabel(i),
              i.plan === "commission" ? `${i.orders_count} · ${rupees(i.order_value)}` : "—",
              rupees(i.fee),
              i.carried_in ? rupees(i.carried_in) : "—",
              <b key="a">{rupees(i.amount)}</b>,
              <span
                key="s"
                className={`pill ${
                  i.status === "paid"
                    ? "bg-mint text-brand-dark"
                    : late
                      ? "bg-[#fef2f2] text-danger"
                      : i.status === "open"
                        ? "bg-warn-bg text-warn"
                        : "bg-slate-100 text-muted"
                }`}
              >
                {late ? "overdue" : i.status === "carried" ? "rolled over" : i.status}
              </span>,
              i.status === "paid" ? `paid ${fmtWhen(i.paid_at)}` : i.due_at ? `due ${fmtWhen(i.due_at)}` : "—",
              i.status === "open" ? (
                <form key="f" action={settleInvoice} className="flex gap-1.5">
                  <input type="hidden" name="invoice_id" value={i.id} />
                  <button name="action" value="paid" className="btn-dark h-8 px-2.5 text-xs">
                    Mark paid
                  </button>
                  <button name="action" value="waive" className="btn-ghost h-8 px-2.5 text-xs">
                    Waive
                  </button>
                  {i.razorpay_link_url ? (
                    <a href={i.razorpay_link_url} target="_blank" rel="noreferrer" className="btn-ghost h-8 px-2.5 text-xs">
                      Link
                    </a>
                  ) : (
                    <button name="action" value="link" className="btn-ghost h-8 px-2.5 text-xs">
                      Make link
                    </button>
                  )}
                </form>
              ) : (
                ""
              ),
            ];
          })}
          empty="No bills yet."
        />
      </section>

      <section className="card overflow-hidden">
        <h2 className="p-4 text-sm font-semibold text-ink-2">Orders · {rangeLabel}</h2>
        <Table
          head={["When", "Customer", "Phone", "What", "Amount", "Xero fee", "Paid by", "Status"]}
          rows={data.orders.map((o) => [
            fmtWhen(o.submitted_at),
            o.customer_name ?? "—",
            o.customer_phone ?? "—",
            `${o.files ? `${o.files} file${o.files > 1 ? "s" : ""} · ${o.pages}p` : ""}${o.files && o.services ? " + " : ""}${
              o.services ? `${o.services} service${o.services > 1 ? "s" : ""}` : ""
            }`,
            rupees(o.total),
            o.commission ? rupees(o.commission) : "—",
            `${o.payment_method === "counter" ? "Cash" : o.payment_method === "online" ? "Online" : "UPI"}${
              o.payment_status === "paid" ? "" : o.payment_status === "refunded" ? " · refunded" : " · unpaid"
            }`,
            <StatusPill key="s" status={o.status} />,
          ])}
          empty="No orders in this period."
        />
      </section>

      <section className="card p-4 grid sm:grid-cols-2 gap-4 text-sm">
        <div>
          <h2 className="font-semibold">Shop settings</h2>
          <ul className="mt-2 space-y-1 text-ink-2">
            <li>Order link: /s/{shop.slug}</li>
            <li>UPI ID: {shop.upi_id ?? "—"}</li>
            <li>Cash at counter: {shop.accepts_counter ? "yes" : "no"}</li>
            <li>Orders from home: {shop.accepts_remote ? "yes" : "no"}</li>
          </ul>
        </div>
        <div>
          <h2 className="font-semibold">Razorpay Route account</h2>
          <p className="text-muted mt-1">Only needed if Route is enabled later.</p>
          <form action={linkAccount} className="mt-2 flex gap-2">
            <input type="hidden" name="shop_id" value={shop.id} />
            <input name="account" defaultValue={shop.razorpay_account_id ?? ""} placeholder="acc_XXXXXXXXXXXX" className="input h-9 text-sm font-mono" />
            <button className="btn-ghost h-9 text-sm">Save</button>
          </form>
        </div>
      </section>
    </div>
  );
}
