"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowDown, Search } from "lucide-react";

export type ShopRow = {
  id: string;
  name: string;
  area: string;
  owner: string;
  phone: string;
  email: string;
  freeLeft: number;
  plan: string;
  status: "open" | "closed" | "paused";
  joined: string;
  orders: number;
  pages: number;
  value: number;
  active: number;
  unbilled: number;
  paid: number;
  pending: number;
  overdue: number;
  lastOrder: string;
  lastOrderTs: number;
  onMap: boolean;
};

const COLS: { key: keyof ShopRow; label: string; num?: boolean }[] = [
  { key: "name", label: "Shop" },
  { key: "status", label: "Status" },
  { key: "plan", label: "Plan" },
  { key: "orders", label: "Orders", num: true },
  { key: "pages", label: "Pages", num: true },
  { key: "value", label: "Order value", num: true },
  { key: "active", label: "In queue", num: true },
  { key: "unbilled", label: "Fee this week", num: true },
  { key: "paid", label: "Paid to Xero", num: true },
  { key: "pending", label: "Pending", num: true },
  { key: "lastOrderTs", label: "Last order", num: true },
];

const inr = (n: number) =>
  "₹" + n.toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });

type Filter = "all" | "free" | "past free" | "paused";
const is = (r: ShopRow, k: Filter) =>
  k === "all" || (k === "free" ? r.freeLeft > 0 : k === "past free" ? r.freeLeft === 0 : r.status === "paused");

export function ShopsTable({ rows }: { rows: ShopRow[] }) {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<Filter>("all");
  const [sort, setSort] = useState<keyof ShopRow>("value");

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return rows
      .filter((r) => is(r, status))
      .filter((r) => !s || [r.name, r.area, r.owner, r.phone, r.email].some((x) => x.toLowerCase().includes(s)))
      .sort((a, b) => {
        const x = a[sort];
        const y = b[sort];
        return typeof x === "number" && typeof y === "number" ? y - x : String(x).localeCompare(String(y));
      });
  }, [rows, q, status, sort]);

  return (
    <div className="card overflow-hidden">
      <div className="p-4 flex flex-wrap items-center gap-2 border-b border-line">
        <label className="relative flex-1 min-w-[220px]">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input className="input h-10 pl-9 text-sm" placeholder="Search shop, area, owner, phone, email" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <div className="inline-flex rounded-lg bg-paper border border-line p-0.5">
          {(["all", "free", "past free", "paused"] as const).map((k) => (
            <button
              key={k}
              onClick={() => setStatus(k)}
              className={`h-8 px-3 rounded-md text-sm capitalize ${status === k ? "bg-ink text-white" : "text-ink-2"}`}
            >
              {k} {rows.filter((r) => is(r, k)).length}
            </button>
          ))}
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-xs text-muted text-left bg-paper/60">
            <tr className="border-b border-line">
              {COLS.map((c) => (
                <th key={c.key} className={`px-3 py-2 font-medium whitespace-nowrap ${c.num ? "text-right" : ""}`}>
                  <button onClick={() => setSort(c.key)} className={`inline-flex items-center gap-1 ${sort === c.key ? "text-ink" : ""}`}>
                    {c.label} {sort === c.key && <ArrowDown size={12} />}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} className="border-b border-line last:border-0 hover:bg-paper/60">
                <td className="px-3 py-2.5">
                  <Link href={`/admin/shops/${r.id}`} className="font-medium hover:underline">
                    {r.name}
                  </Link>
                  <span className="block text-xs text-muted">
                    {r.area} · {r.owner} · {r.phone}
                    {r.email && ` · ${r.email}`}
                    {!r.onMap && <span className="text-warn"> · no location</span>}
                  </span>
                </td>
                <td className="px-3 py-2.5">
                  <span
                    className={`pill ${
                      r.status === "open" ? "bg-mint text-brand-dark" : r.status === "paused" ? "bg-[#fef2f2] text-danger" : "bg-slate-100 text-muted"
                    }`}
                  >
                    {r.status}
                  </span>
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap">
                  {r.freeLeft > 0 ? (
                    <>
                      <span className="pill bg-mint text-brand-dark">Free · {r.freeLeft} day{r.freeLeft > 1 ? "s" : ""} left</span>
                      <span className="block text-xs text-muted mt-0.5">then {r.plan}</span>
                    </>
                  ) : (
                    r.plan
                  )}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums">{r.orders}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{r.pages.toLocaleString("en-IN")}</td>
                <td className="px-3 py-2.5 text-right tabular-nums font-medium">{inr(r.value)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{r.active || "—"}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{r.unbilled ? inr(r.unbilled) : "—"}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{r.paid ? inr(r.paid) : "—"}</td>
                <td className={`px-3 py-2.5 text-right tabular-nums ${r.overdue ? "text-danger font-semibold" : ""}`}>
                  {r.pending ? inr(r.pending) : "—"}
                </td>
                <td className="px-3 py-2.5 text-right whitespace-nowrap text-muted">{r.lastOrder}</td>
              </tr>
            ))}
            {!shown.length && (
              <tr>
                <td colSpan={COLS.length} className="px-4 py-8 text-center text-muted">
                  No shops match.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
