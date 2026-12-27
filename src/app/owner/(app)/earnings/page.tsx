"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CreditCard, Download, FileText, Loader2, Search, Store, Wallet } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { fetchAll } from "@/lib/parallel";
import { rupees, round2 } from "@/lib/pricing";
import type { Order } from "@/lib/types";
import { useShop } from "../OwnerContext";

type Row = Order & { files: number; pages: number; services: string[] };
type RangeKey = "today" | "yesterday" | "7d" | "month" | "custom";

const IST = "Asia/Kolkata";
const dateIST = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: IST }).format(d);
const addDays = (ymd: string, n: number) => {
  const d = new Date(`${ymd}T12:00:00+05:30`);
  d.setUTCDate(d.getUTCDate() + n);
  return dateIST(d);
};
const fmtTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-IN", { timeZone: IST, hour: "numeric", minute: "2-digit" });
const fmtDay = (ymd: string) =>
  new Date(`${ymd}T12:00:00+05:30`).toLocaleDateString("en-IN", { timeZone: IST, day: "numeric", month: "short", weekday: "short" });

const METHOD: Record<Order["payment_method"], { label: string; cls: string }> = {
  online: { label: "Online", cls: "bg-mint text-brand-dark" },
  upi: { label: "UPI", cls: "bg-[#eef2ff] text-[#4338ca]" },
  counter: { label: "Cash/counter", cls: "bg-slate-100 text-ink-2" },
};

export default function EarningsPage() {
  const shop = useShop();
  const today = dateIST(new Date());
  const [range, setRange] = useState<RangeKey>("today");
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [q, setQ] = useState("");

  const [start, end] = useMemo((): [string, string] => {
    switch (range) {
      case "today":
        return [today, today];
      case "yesterday":
        return [addDays(today, -1), addDays(today, -1)];
      case "7d":
        return [addDays(today, -6), today];
      case "month":
        return [today.slice(0, 8) + "01", today];
      default:
        return from <= to ? [from, to] : [to, from];
    }
  }, [range, from, to, today]);

  const asked = useRef(0);
  const load = useCallback(async () => {
    const mine = ++asked.current;
    const sb = supabaseBrowser();
    type Line = { kind: string; printed_pages: number | null; copies: number; service_name: string | null; qty: number };
    try {
      const list = await fetchAll<Order & { order_items: Line[] }>((a, b) =>
        sb
          .from("orders")
          .select("*,order_items(kind,printed_pages,copies,service_name,qty)")
          .eq("shop_id", shop.id)
          .in("payment_status", ["paid", "refunded"])
          .gte("paid_at", `${start}T00:00:00+05:30`)
          .lt("paid_at", `${addDays(end, 1)}T00:00:00+05:30`)
          .order("paid_at", { ascending: false })
          .order("id")
          .range(a, b)
      );
      if (mine !== asked.current) return; // a newer date range was picked meanwhile
      setRows(
        list.map(({ order_items: its, ...o }) => {
          const files = its.filter((x) => x.kind === "file");
          return {
            ...o,
            total: Number(o.total),
            commission: Number(o.commission),
            shop_amount: Number(o.shop_amount),
            files: files.length,
            pages: files.reduce((a, x) => a + (x.printed_pages ?? 0) * x.copies, 0),
            services: its.filter((x) => x.kind === "service").map((x) => `${x.service_name} ×${x.qty}`),
          };
        })
      );
    } catch (e) {
      console.error(e);
      if (mine === asked.current) setRows((r) => r ?? []);
    }
  }, [shop.id, start, end]);

  useEffect(() => {
    setRows(null);
    load();
  }, [load]);

  // live: refresh when any order of this shop changes
  useEffect(() => {
    if (end < today) return;
    const sb = supabaseBrowser();
    let t: ReturnType<typeof setTimeout> | undefined;
    const ch = sb
      .channel(`earnings-${shop.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "orders", filter: `shop_id=eq.${shop.id}` }, () => {
        clearTimeout(t);
        t = setTimeout(load, 600);
      })
      .subscribe();
    return () => {
      clearTimeout(t);
      sb.removeChannel(ch);
    };
  }, [load, shop.id, end, today]);

  const paid = (rows ?? []).filter((r) => r.payment_status === "paid");
  const sum = (xs: Row[], k: "total" | "commission" | "shop_amount") => round2(xs.reduce((a, r) => a + Number(r[k]), 0));
  const online = paid.filter((r) => r.payment_method === "online");
  const offline = paid.filter((r) => r.payment_method !== "online");
  const stats = {
    collected: sum(paid, "total"),
    youGet: sum(paid, "shop_amount"),
    feeDeducted: sum(online, "commission"),
    feeDue: sum(offline, "commission"),
    orders: paid.length,
    pages: paid.reduce((a, r) => a + r.pages, 0),
    refunded: (rows ?? []).filter((r) => r.payment_status === "refunded").length,
    byMethod: (["online", "upi", "counter"] as const).map((m) => ({
      m,
      amount: sum(paid.filter((r) => r.payment_method === m), "total"),
      count: paid.filter((r) => r.payment_method === m).length,
    })),
  };

  // chart buckets: hours for one day, days for a range
  const singleDay = start === end;
  const buckets = useMemo(() => {
    if (singleDay) {
      const hours = Array.from({ length: 24 }, (_, h) => ({ key: String(h), label: h % 3 === 0 ? `${((h + 11) % 12) + 1}${h < 12 ? "a" : "p"}` : "", amount: 0 }));
      for (const r of paid) {
        const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: IST, hour: "2-digit", hour12: false }).format(new Date(r.paid_at!)));
        hours[h % 24].amount += Number(r.total);
      }
      const active = hours.findIndex((x) => x.amount > 0);
      return hours.slice(Math.min(active === -1 ? 8 : active, 8), 23);
    }
    const days: { key: string; label: string; amount: number }[] = [];
    for (let d = start; d <= end; d = addDays(d, 1)) days.push({ key: d, label: d.slice(8), amount: 0 });
    for (const r of paid) {
      const k = dateIST(new Date(r.paid_at!));
      const b = days.find((x) => x.key === k);
      if (b) b.amount += Number(r.total);
    }
    return days;
  }, [paid, singleDay, start, end]);
  const maxBucket = Math.max(1, ...buckets.map((b) => b.amount));

  const daily = useMemo(() => {
    if (singleDay) return [];
    const map = new Map<string, Row[]>();
    for (const r of paid) {
      const k = dateIST(new Date(r.paid_at!));
      map.set(k, [...(map.get(k) ?? []), r]);
    }
    return [...map.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }, [paid, singleDay]);

  const shown = (rows ?? []).filter((r) => {
    const s = q.trim().toLowerCase();
    return !s || (r.customer_name ?? "").toLowerCase().includes(s) || (r.customer_phone ?? "").includes(s);
  });

  const exportCsv = () => {
    const head = ["Date", "Time", "Customer", "Phone", "Method", "Status", "Files", "Pages", "Services", "Amount", "Xero fee", "You get", "Payment ID"];
    const lines = (rows ?? []).map((r) => [
      dateIST(new Date(r.paid_at!)),
      fmtTime(r.paid_at!),
      r.customer_name ?? "",
      r.customer_phone ?? "",
      METHOD[r.payment_method].label,
      r.payment_status,
      r.files,
      r.pages,
      r.services.join("; "),
      r.total,
      r.commission,
      r.shop_amount,
      r.razorpay_payment_id ?? "",
    ]);
    const csv = [head, ...lines].map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `xero-earnings-${start}${start !== end ? `-to-${end}` : ""}.csv`;
    a.click();
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            Earnings
            {end >= today && (
              <span className="pill bg-mint text-brand-dark text-[11px]">
                <span className="size-1.5 rounded-full bg-brand animate-pulse" /> Live
              </span>
            )}
          </h1>
          <p className="text-sm text-muted">
            {singleDay ? fmtDay(start) : `${fmtDay(start)} – ${fmtDay(end)}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-white border border-line p-1">
            {(
              [
                ["today", "Today"],
                ["yesterday", "Yesterday"],
                ["7d", "7 days"],
                ["month", "This month"],
                ["custom", "Pick dates"],
              ] as const
            ).map(([k, l]) => (
              <button
                key={k}
                onClick={() => setRange(k)}
                className={`h-8 px-3 rounded-lg text-sm font-medium ${range === k ? "bg-ink text-white" : "text-ink-2"}`}
              >
                {l}
              </button>
            ))}
          </div>
          {range === "custom" && (
            <div className="flex items-center gap-1.5">
              <input type="date" className="input h-10 w-40" value={from} max={today} onChange={(e) => setFrom(e.target.value)} />
              <span className="text-muted">–</span>
              <input type="date" className="input h-10 w-40" value={to} max={today} onChange={(e) => setTo(e.target.value)} />
            </div>
          )}
        </div>
      </div>

      {!rows ? (
        <div className="mt-10 grid place-items-center">
          <Loader2 className="animate-spin text-brand" />
        </div>
      ) : (
        <>
          {/* Headline numbers */}
          <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-ink text-white p-4 col-span-2 lg:col-span-1">
              <p className="text-sm text-slate-300">You earn</p>
              <p className="font-display text-4xl font-bold mt-1">{rupees(Math.round(stats.youGet * 100) / 100)}</p>
              <p className="text-xs text-slate-400 mt-1">
                after Xero&apos;s fee ·{" "}
                <a href="/owner/billing" className="underline">
                  plan &amp; bills
                </a>
              </p>
            </div>
            <Stat label="Total collected" value={rupees(stats.collected)} sub={`${stats.orders} paid order${stats.orders === 1 ? "" : "s"}`} />
            <Stat label="Pages printed" value={stats.pages.toLocaleString("en-IN")} sub={stats.refunded ? `${stats.refunded} refunded` : "from paid orders"} />
            <Stat
              label="Xero fee"
              value={rupees(round2(stats.feeDeducted + stats.feeDue))}
              sub={
                stats.feeDue + stats.feeDeducted > 0
                  ? "on the 5% plan · billed every Monday"
                  : "₹0 here on the monthly plan"
              }
            />
          </div>

          {/* Chart + method split */}
          <div className="mt-4 grid lg:grid-cols-[1fr_300px] gap-4">
            <section className="card p-4">
              <h2 className="font-semibold text-sm">{singleDay ? "Payments by hour" : "Payments by day"}</h2>
              {stats.orders === 0 ? (
                <p className="py-10 text-center text-sm text-muted">No payments in this period yet.</p>
              ) : (
                <div className="mt-4 flex items-end gap-1 h-40">
                  {buckets.map((b) => (
                    <div key={b.key} className="flex-1 flex flex-col items-center justify-end h-full min-w-0 group">
                      <span className="text-[10px] text-ink-2 opacity-0 group-hover:opacity-100 tabular-nums whitespace-nowrap">
                        {b.amount ? rupees(Math.round(b.amount)) : ""}
                      </span>
                      <div
                        className={`w-full max-w-8 rounded-t-md ${b.amount ? "bg-brand" : "bg-line"}`}
                        style={{ height: `${Math.max(2, (b.amount / maxBucket) * 100)}%` }}
                        title={`${b.amount ? rupees(Math.round(b.amount)) : "₹0"}`}
                      />
                      <span className="mt-1 text-[10px] text-muted h-3">{b.label}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
            <section className="card p-4">
              <h2 className="font-semibold text-sm">How customers paid</h2>
              <ul className="mt-3 space-y-3">
                {stats.byMethod.map(({ m, amount, count }) => (
                  <li key={m}>
                    <div className="flex items-center justify-between text-sm">
                      <span className="inline-flex items-center gap-2">
                        {m === "counter" ? <Store size={15} /> : m === "online" ? <CreditCard size={15} /> : <Wallet size={15} />}
                        {METHOD[m].label}
                        <span className="text-muted">· {count}</span>
                      </span>
                      <b className="tabular-nums">{rupees(amount)}</b>
                    </div>
                    <div className="mt-1 h-1.5 rounded-full bg-paper overflow-hidden">
                      <div className="h-full bg-brand rounded-full" style={{ width: `${stats.collected ? (amount / stats.collected) * 100 : 0}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          {/* Day by day */}
          {daily.length > 0 && (
            <section className="card mt-4 overflow-hidden">
              <h2 className="px-4 pt-4 pb-2 font-semibold text-sm">Day by day</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-xs text-muted text-left">
                    <tr className="border-b border-line">
                      <th className="px-4 py-2 font-medium">Day</th>
                      <th className="px-4 py-2 font-medium text-right">Orders</th>
                      <th className="px-4 py-2 font-medium text-right">Collected</th>
                      <th className="px-4 py-2 font-medium text-right">Xero fee</th>
                      <th className="px-4 py-2 font-medium text-right">You earn</th>
                    </tr>
                  </thead>
                  <tbody>
                    {daily.map(([d, rs]) => (
                      <tr key={d} className="border-b border-line last:border-0">
                        <td className="px-4 py-2.5">{fmtDay(d)}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{rs.length}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{rupees(sum(rs, "total"))}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-muted">{rupees(sum(rs, "commission"))}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums font-semibold">{rupees(sum(rs, "shop_amount"))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Every payment */}
          <section className="card mt-4 overflow-hidden">
            <div className="p-4 flex flex-wrap items-center gap-2 justify-between border-b border-line">
              <h2 className="font-semibold text-sm">Every payment</h2>
              <div className="flex items-center gap-2">
                <label className="relative">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                  <input className="input h-9 pl-9 w-52 text-sm" placeholder="Search name or phone" value={q} onChange={(e) => setQ(e.target.value)} />
                </label>
                <button className="btn-ghost h-9 text-sm" onClick={exportCsv} disabled={!rows.length}>
                  <Download size={15} /> CSV
                </button>
              </div>
            </div>
            {shown.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted">No payments to show.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[720px]">
                  <thead className="text-xs text-muted text-left">
                    <tr className="border-b border-line">
                      <th className="px-4 py-2 font-medium">When</th>
                      <th className="px-4 py-2 font-medium">Customer</th>
                      <th className="px-4 py-2 font-medium">What</th>
                      <th className="px-4 py-2 font-medium">Paid by</th>
                      <th className="px-4 py-2 font-medium text-right">Amount</th>
                      <th className="px-4 py-2 font-medium text-right">You get</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((r) => (
                      <tr key={r.id} className={`border-b border-line last:border-0 ${r.payment_status === "refunded" ? "opacity-50" : ""}`}>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <span className="font-medium">{fmtTime(r.paid_at!)}</span>
                          {!singleDay && <span className="block text-xs text-muted">{fmtDay(dateIST(new Date(r.paid_at!)))}</span>}
                        </td>
                        <td className="px-4 py-2.5">
                          <span className="font-medium">{r.customer_name}</span>
                          {r.customer_phone && (
                            <a href={`tel:${r.customer_phone}`} className="block text-xs text-muted">
                              {r.customer_phone}
                            </a>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-ink-2">
                          {r.files > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <FileText size={13} /> {r.files} file{r.files > 1 ? "s" : ""} · {r.pages} pages
                            </span>
                          )}
                          {r.services.length > 0 && <span className="block text-xs text-muted">{r.services.join(", ")}</span>}
                        </td>
                        <td className="px-4 py-2.5">
                          <span className={`pill ${METHOD[r.payment_method].cls}`}>{METHOD[r.payment_method].label}</span>
                          {r.payment_status === "refunded" && <span className="pill bg-slate-100 text-muted ml-1">Refunded</span>}
                          {r.payout_status === "processed" && <span className="block text-[11px] text-brand-dark mt-0.5">Sent to your UPI</span>}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{rupees(r.total)}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums font-semibold">
                          {r.payment_status === "refunded" ? "—" : rupees(r.shop_amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="font-display text-2xl font-bold mt-1 tabular-nums">{value}</p>
      {sub && <p className="text-xs text-muted mt-1">{sub}</p>}
    </div>
  );
}
