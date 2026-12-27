"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarClock, Check, CheckCircle2, ExternalLink, Loader2, Receipt, Sparkles } from "lucide-react";
import { fetchAll } from "@/lib/parallel";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { rupees, round2 } from "@/lib/pricing";
import {
  BILL_GRACE_DAYS,
  COMMISSION_PCT,
  MIN_BILL_AMOUNT,
  MONTHLY_PLAN_PRICE,
  PLAN_BREAK_EVEN,
  type Plan,
} from "@/lib/config";
import {
  addDays,
  firstOfNextMonth,
  fmtDate,
  freeDaysLeft,
  invoiceLabel,
  istDate,
  istStart,
  mondayOf,
  planOn,
  PLAN_NAME,
  type PlanPeriod,
} from "@/lib/billing-shared";
import { Autopay } from "./Autopay";
import { useOwner, useShop } from "../OwnerContext";

export type Invoice = {
  id: string;
  plan: Plan;
  period_start: string;
  period_end: string;
  orders_count: number;
  order_value: number;
  fee: number;
  carried_in: number;
  amount: number;
  status: "open" | "paid" | "carried" | "waived";
  due_at: string | null;
  razorpay_link_url: string | null;
  paid_at: string | null;
  note: string | null;
  rolled_into: string | null;
  razorpay_subscription_id: string | null;
  created_at: string;
};

export default function BillingPage() {
  const shop = useShop();
  const { planChosen } = useOwner();
  const today = istDate();
  const [periods, setPeriods] = useState<PlanPeriod[] | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [week, setWeek] = useState({ fee: 0, orders: 0 });
  const [last30, setLast30] = useState(0);
  const [switching, setSwitching] = useState<Plan | null>(null);
  const [msg, setMsg] = useState("");
  const [justPaid, setJustPaid] = useState(false);

  const load = useCallback(async () => {
    const sb = supabaseBrowser();
    const weekStart = mondayOf(today);
    const [p, inv, wk, month] = await Promise.all([
      sb.from("plan_periods").select("shop_id,plan,starts_on").eq("shop_id", shop.id),
      sb.from("invoices").select("*").eq("shop_id", shop.id).order("period_start", { ascending: false }).limit(60),
      fetchAll<{ commission: number }>((a, b) =>
        sb
          .from("orders")
          .select("commission,payment_method")
          .eq("shop_id", shop.id)
          .gte("billable_at", istStart(weekStart))
          .neq("payment_method", "online")
          .order("id")
          .range(a, b)
      ),
      fetchAll<{ total: number }>((a, b) =>
        sb.from("orders").select("total").eq("shop_id", shop.id).gte("billable_at", istStart(addDays(today, -29))).order("id").range(a, b)
      ),
    ]);
    setPeriods((p.data ?? []) as PlanPeriod[]);
    setInvoices(((inv.data ?? []) as Invoice[]).map((i) => ({ ...i, amount: Number(i.amount), fee: Number(i.fee) })));
    setWeek({
      fee: round2(wk.reduce((a, o) => a + Number(o.commission), 0)),
      orders: wk.length,
    });
    setLast30(round2(month.reduce((a, o) => a + Number(o.total), 0)));
  }, [shop.id, today]);

  useEffect(() => {
    const paid = new URLSearchParams(location.search).has("paid");
    setJustPaid(paid);
    // make sure payments made on Razorpay show up even if the webhook is slow
    load().catch(console.error);
    fetch("/api/owner/billing/refresh", { method: "POST" })
      .then(load)
      .catch(console.error);
  }, [load]);

  if (!periods) {
    return (
      <div className="mt-16 grid place-items-center">
        <Loader2 className="animate-spin text-brand" />
      </div>
    );
  }

  const current = planOn(periods, today) // null: the owner will choose after the trial;
  const pending = periods.find((p) => p.starts_on > today);
  const open = invoices.filter((i) => i.status === "open");
  const overdue = open.filter((i) => i.due_at && new Date(i.due_at) < new Date());
  // small bills waiting to be added to the next one
  const carriedTotal = round2(
    invoices.filter((i) => i.status === "carried" && !i.rolled_into).reduce((a, i) => a + i.amount, 0)
  );
  const commissionCost30 = round2((last30 * COMMISSION_PCT) / 100);

  const freeLeft = shop.billing_starts_on ? freeDaysLeft(shop.billing_starts_on, today) : 0;

  const switchTo = async (plan: Plan) => {
    setSwitching(plan);
    setMsg("");
    const res = await fetch("/api/owner/plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plan }),
    });
    const j = await res.json().catch(() => ({}));
    setSwitching(null);
    if (!res.ok) return setMsg(j.error || "Couldn't change plan");
    setMsg(
      j.startsOn && j.startsOn > today
        ? `Done. You'll move to ${PLAN_NAME[plan]} on ${fmtDate(j.startsOn, { day: "numeric", month: "long" })}.`
        : j.startsOn
          ? `Done. You're now on ${PLAN_NAME[plan]}.`
          : `Done. You'll stay on ${PLAN_NAME[plan]}.`
    );
    if (!current) planChosen();
    load();
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Plan &amp; bills</h1>
        <p className="text-sm text-muted">What you pay Xero. Customers always pay you directly.</p>
      </div>

      {justPaid && (
        <div className="rounded-2xl bg-mint border border-brand/20 p-4 flex gap-3 text-sm">
          <CheckCircle2 className="text-brand-dark shrink-0" />
          <p>
            <b>Thanks!</b> If you just paid, it shows here within a minute. Your shop keeps taking orders.
          </p>
        </div>
      )}

      {/* Bills to pay */}
      {open.map((inv) => {
        const late = inv.due_at && new Date(inv.due_at) < new Date();
        return (
          <section
            key={inv.id}
            className={`rounded-2xl p-5 flex flex-wrap items-center gap-4 ${late ? "bg-[#fef2f2] border border-danger/30" : "bg-warn-bg border border-warn/20"}`}
          >
            <Receipt className={late ? "text-danger" : "text-warn"} />
            <div className="flex-1 min-w-[220px]">
              <p className="font-semibold text-ink">
                {late ? "Overdue · new orders are paused" : "Bill to pay"} · {rupees(inv.amount)}
              </p>
              <p className="text-sm text-ink-2">
                {invoiceLabel(inv)}
                {inv.carried_in > 0 && ` · includes ${rupees(inv.carried_in)} from earlier`}
                {inv.due_at &&
                  ` · ${late ? "was due" : "due by"} ${new Date(addDays(istDate(new Date(inv.due_at)), -1) + "T12:00:00+05:30").toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}`}
              </p>
            </div>
            {inv.razorpay_link_url ? (
              <a href={inv.razorpay_link_url} className={late ? "btn-dark" : "btn-primary"}>
                Pay {rupees(inv.amount)} <ExternalLink size={15} />
              </a>
            ) : (
              <span className="text-sm text-muted">Payment link coming shortly. Refresh in a minute.</span>
            )}
          </section>
        );
      })}

      {freeLeft > 0 && (
        <section className="rounded-2xl bg-mint border border-brand/20 p-5">
          <p className="font-display text-xl font-bold">
            Free plan · {freeLeft === 1 ? "last day" : `${freeLeft} days left`}
          </p>
          <p className="mt-1 text-sm text-ink-2">
            You pay Xero nothing for orders placed before {fmtDate(shop.billing_starts_on!, { weekday: "long", day: "numeric", month: "long" })}. {current ? (
              <>
                From that day, <b>{PLAN_NAME[current]}</b> starts. Pick the other plan below if it suits you better.
              </>
            ) : (
              <b>Choose a plan before then to keep taking orders.</b>
            )}
          </p>
        </section>
      )}

      {/* Plans */}
      <section className="grid sm:grid-cols-2 gap-3">
        {(["commission", "monthly"] as Plan[]).map((p) => {
          const isCurrent = current === p;
          const isPending = pending?.plan === p;
          return (
            <div key={p} className={`card p-5 ${isCurrent ? "ring-2 ring-brand border-brand" : ""}`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-display text-2xl font-bold">
                    {p === "commission" ? `${COMMISSION_PCT}%` : rupees(MONTHLY_PLAN_PRICE)}
                    <span className="text-base font-medium text-muted">
                      {p === "commission" ? " of each order" : " per month"}
                    </span>
                  </p>
                  <p className="mt-1 text-sm text-ink-2">
                    {p === "commission"
                      ? `Pay only when you print. Billed every Monday. Bills under ₹${MIN_BILL_AMOUNT} roll into the next week.`
                      : "One fixed price, unlimited orders. Pay by autopay, or by a bill on the 1st for the month before."}
                  </p>
                </div>
                {isCurrent && (
                  <span className="pill bg-mint text-brand-dark shrink-0">
                    <Check size={12} /> Your plan
                  </span>
                )}
              </div>
              <p className="mt-3 text-xs text-muted">
                {p === "commission"
                  ? `Best if your Xero orders are under ${rupees(PLAN_BREAK_EVEN)} a month.`
                  : `Best if your Xero orders are over ${rupees(PLAN_BREAK_EVEN)} a month.`}
              </p>
              {isPending && pending && (
                <p className="mt-3 text-sm text-brand-dark flex items-center gap-1.5">
                  <CalendarClock size={15} /> Starts {fmtDate(pending.starts_on, { day: "numeric", month: "long" })}
                </p>
              )}
              {!isCurrent && !isPending && (
                <button className="btn-dark w-full mt-4" disabled={!!switching} onClick={() => switchTo(p)}>
                  {switching === p && <Loader2 size={16} className="animate-spin" />} {current ? "Switch to this plan" : "Choose this plan"}
                </button>
              )}
              {isCurrent && pending && (
                <button className="btn-ghost w-full mt-4" disabled={!!switching} onClick={() => switchTo(p)}>
                  Stay on this plan
                </button>
              )}
            </div>
          );
        })}
      </section>
      {msg && <p className="text-sm text-brand-dark">{msg}</p>}
      {(pending?.plan ?? current) === "monthly" && <Autopay shopId={shop.id} onChanged={load} />}
      <p className="text-xs text-muted -mt-2">
        Plan changes start on the 1st of next month (straight away during your free plan, or if you haven&apos;t printed any Xero orders yet).
      </p>

      {/* Running total */}
      <section className="grid sm:grid-cols-2 gap-3">
        <div className="card p-5">
          <p className="text-sm text-muted">{current !== "monthly" ? "Xero fee so far this week" : "This month"}</p>
          <p className="font-display text-3xl font-bold mt-1">
            {current !== "monthly" ? rupees(week.fee) : freeLeft > 0 ? "₹0" : rupees(MONTHLY_PLAN_PRICE)}
          </p>
          <p className="text-xs text-muted mt-1">
            {current !== "monthly"
              ? `${week.orders} order${week.orders === 1 ? "" : "s"} printed since Monday · billed next Monday${
                  carriedTotal > 0 ? ` · plus ${rupees(carriedTotal)} carried` : ""
                }`
              : freeLeft > 0
                ? `Free until ${fmtDate(addDays(shop.billing_starts_on!, -1), { day: "numeric", month: "long" })}. After that you pay only for the days you use.`
                : `Billed on ${fmtDate(firstOfNextMonth(today), { day: "numeric", month: "long" })}, only for the days you were on this plan`}
          </p>
        </div>
        <div className="card p-5">
          <p className="text-sm text-muted flex items-center gap-1.5">
            <Sparkles size={14} className="text-brand" /> Which plan suits you?
          </p>
          <p className="mt-1 text-[15px]">
            Last 30 days you printed Xero orders worth <b>{rupees(last30)}</b>.
          </p>
          <p className="text-sm text-ink-2 mt-1">
            On 5% that&apos;s <b>{rupees(commissionCost30)}</b>; on the monthly plan it&apos;s <b>{rupees(MONTHLY_PLAN_PRICE)}</b>.
          </p>
        </div>
      </section>

      {/* History */}
      <section className="card overflow-hidden">
        <h2 className="px-4 pt-4 pb-2 font-semibold text-sm">Bill history</h2>
        {invoices.length === 0 ? (
          <p className="px-4 pb-6 text-sm text-muted">
            No bills yet. Your first bill comes{" "}
            {current !== "monthly" ? "the Monday after your first printed order" : "on the 1st of next month"}.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[560px]">
              <thead className="text-xs text-muted text-left">
                <tr className="border-b border-line">
                  <th className="px-4 py-2 font-medium">Period</th>
                  <th className="px-4 py-2 font-medium text-right">Orders</th>
                  <th className="px-4 py-2 font-medium text-right">Amount</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((i) => (
                  <tr key={i.id} className="border-b border-line last:border-0">
                    <td className="px-4 py-2.5">{invoiceLabel(i)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {i.plan === "commission" ? `${i.orders_count} · ${rupees(i.order_value)}` : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-semibold">{rupees(i.amount)}</td>
                    <td className="px-4 py-2.5">
                      {i.status === "paid" && <span className="pill bg-mint text-brand-dark">Paid</span>}
                      {i.status === "waived" && <span className="pill bg-slate-100 text-muted">Waived</span>}
                      {i.status === "carried" && <span className="pill bg-slate-100 text-ink-2">Added to next bill</span>}
                      {i.status === "open" &&
                        (i.due_at && new Date(i.due_at) < new Date() ? (
                          <span className="pill bg-[#fef2f2] text-danger">Overdue</span>
                        ) : (
                          <span className="pill bg-warn-bg text-warn">To pay</span>
                        ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="text-xs text-muted">
        5% is counted on orders you print (or mark ready, for services like lamination) through Xero, including cash orders.
        Bills are due {BILL_GRACE_DAYS} days after they&apos;re sent. If a bill isn&apos;t paid, new Xero orders pause until it
        is; orders already in your queue are never affected. {overdue.length > 0 && "Pay above to resume straight away."}
      </p>
    </div>
  );
}
