import Link from "next/link";
import { ArrowRight } from "lucide-react";

/** Page header: title, one line under it, optional right side. */
export function H({ title, sub, right }: { title: string; sub?: string; right?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold">{title}</h1>
        {sub && <p className="text-sm text-muted mt-1">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

/** A titled group of number cards. */
export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-sm font-semibold text-ink-2 mb-2">{title}</h2>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">{children}</div>
    </section>
  );
}

export function Kpi({ label, value, sub, dark, warn }: { label: string; value: string; sub?: string; dark?: boolean; warn?: boolean }) {
  return (
    <div className={`rounded-2xl p-4 ${dark ? "bg-ink text-white" : "card"}`}>
      <p className={`text-xs ${dark ? "text-slate-300" : "text-muted"}`}>{label}</p>
      <p className="font-display text-2xl font-bold mt-1 tabular-nums">{value}</p>
      {sub && <p className={`text-xs mt-0.5 ${warn ? "text-danger font-medium" : dark ? "text-slate-400" : "text-muted"}`}>{sub}</p>}
    </div>
  );
}

export function Row({ icon, href, children }: { icon: React.ReactNode; href: string; children: React.ReactNode }) {
  return (
    <li>
      <Link href={href} className="flex items-start gap-3 py-2.5 hover:bg-paper -mx-2 px-2 rounded-lg">
        <span className="mt-0.5">{icon}</span>
        <span className="flex-1 text-ink-2">{children}</span>
        <ArrowRight size={14} className="text-muted mt-1" />
      </Link>
    </li>
  );
}

export function StatusPill({ status }: { status: string }) {
  const m: Record<string, string> = {
    queued: "bg-slate-100 text-ink-2",
    printing: "bg-mint text-brand-dark",
    ready: "bg-mint text-brand-dark",
    completed: "bg-mint-2 text-brand-dark",
    cancelled: "bg-slate-100 text-muted",
  };
  const label: Record<string, string> = {
    queued: "In queue",
    printing: "Printing",
    ready: "Ready",
    completed: "Collected",
    cancelled: "Cancelled",
  };
  return <span className={`pill ${m[status] ?? "bg-slate-100"}`}>{label[status] ?? status}</span>;
}

export function Table({ head, rows, empty }: { head: string[]; rows: React.ReactNode[][]; empty: string }) {
  if (!rows.length) return <p className="px-4 pb-5 text-sm text-muted">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-xs text-muted text-left">
          <tr className="border-y border-line bg-paper/60">
            {head.map((h, i) => (
              <th key={h} className={`px-4 py-2 font-medium whitespace-nowrap ${i > 0 && i < head.length ? "" : ""}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-line last:border-0">
              {r.map((c, j) => (
                <td key={j} className="px-4 py-2.5 align-top whitespace-nowrap">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
