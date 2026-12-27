"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BellRing,
  CheckCircle2,
  Clock,
  FileText,
  Home,
  Loader2,
  PackageCheck,
  Phone,
  Printer,
  RotateCcw,
  Store,
  Volume2,
  XCircle,
} from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { parsePageRange, rupees } from "@/lib/pricing";
import { buildPrintPdf, printPdfBytes, type PrintPart } from "@/lib/pdf-client";
import type { Order, OrderItem } from "@/lib/types";
import { useOwner, useShop } from "./OwnerContext";
import { Toggle } from "./ShopForm";

type Job = Order & { items: OrderItem[] };
type Tab = "queue" | "ready" | "done";

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

function beep() {
  try {
    const ctx = new AudioContext();
    [0, 0.18].forEach((t) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 988;
      g.gain.value = 0.15;
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.12);
    });
  } catch {}
}

export default function QueuePage() {
  const shop = useShop();
  const { setShop } = useOwner();
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [tab, setTab] = useState<Tab>("queue");
  const [sound, setSound] = useState(false);
  const seen = useRef<Set<string> | null>(null);
  const soundRef = useRef(sound);
  soundRef.current = sound;

  const load = useCallback(async () => {
    const sb = supabaseBrowser();
    const [active, done] = await Promise.all([
      sb.from("orders").select("*").eq("shop_id", shop.id).in("status", ["queued", "printing", "ready"]).order("submitted_at"),
      sb
        .from("orders")
        .select("*")
        .eq("shop_id", shop.id)
        .in("status", ["completed", "cancelled"])
        .eq("queue_date", today())
        .order("submitted_at", { ascending: false })
        .limit(100),
    ]);
    const orders = [...(active.data ?? []), ...(done.data ?? [])] as Order[];
    const ids = orders.map((o) => o.id);
    const { data: items } = ids.length
      ? await sb.from("order_items").select("*").in("order_id", ids).order("position")
      : { data: [] };
    const byOrder: Record<string, OrderItem[]> = {};
    for (const it of (items ?? []) as OrderItem[]) (byOrder[it.order_id] ??= []).push(it);
    const next = orders.map((o) => ({ ...o, total: Number(o.total), items: byOrder[o.id] ?? [] }));

    // alert for new orders
    const queuedIds = next.filter((o) => o.status === "queued").map((o) => o.id);
    if (seen.current) {
      const fresh = queuedIds.filter((id) => !seen.current!.has(id));
      if (fresh.length) {
        if (soundRef.current) beep();
        navigator.vibrate?.(200);
      }
    }
    seen.current = new Set(next.map((o) => o.id));
    setJobs(next);
  }, [shop.id]);

  useEffect(() => {
    load();
    const sb = supabaseBrowser();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const channel = sb
      .channel(`orders-${shop.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "orders", filter: `shop_id=eq.${shop.id}` }, () => {
        clearTimeout(timer);
        timer = setTimeout(load, 400);
      })
      .subscribe();
    const poll = setInterval(load, 20000); // safety net if realtime drops
    return () => {
      clearInterval(poll);
      clearTimeout(timer);
      sb.removeChannel(channel);
    };
  }, [load, shop.id]);

  const groups = useMemo(() => {
    const j = jobs ?? [];
    return {
      queue: j.filter((o) => o.status === "queued" || o.status === "printing"),
      ready: j.filter((o) => o.status === "ready"),
      done: j.filter((o) => o.status === "completed" || o.status === "cancelled"),
    };
  }, [jobs]);

  useEffect(() => {
    document.title = groups.queue.length ? `(${groups.queue.length}) Queue · Xero` : "Queue · Xero";
  }, [groups.queue.length]);

  const earnedToday = (jobs ?? [])
    .filter(
      (o) =>
        o.payment_status === "paid" &&
        o.paid_at &&
        new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(o.paid_at)) === today()
    )
    .reduce((a, o) => a + Number(o.shop_amount), 0);

  return (
    <div className="mx-auto max-w-6xl px-4 py-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="card px-4 py-3 flex-1 min-w-[260px]">
          <Toggle
            on={shop.is_open}
            title={shop.is_open ? "Shop is open" : "Shop is closed"}
            sub={shop.is_open ? "Customers can see you and order" : "Customers see you as closed"}
            onChange={async (v) => {
              const { data } = await supabaseBrowser().from("shops").update({ is_open: v }).eq("id", shop.id).select("*").single();
              if (data) setShop(data);
            }}
          />
        </div>
        <Stat label="Waiting" value={groups.queue.length} />
        <Stat label="Ready" value={groups.ready.length} />
        <a href="/owner/earnings">
          <Stat label="You earned today" value={rupees(Math.round(earnedToday))} />
        </a>
        <button
          onClick={() => {
            setSound(!sound);
            if (!sound) beep();
          }}
          className={`card h-[62px] px-4 flex items-center gap-2 text-sm font-medium ${sound ? "text-brand-dark" : "text-muted"}`}
          title="Sound for new orders"
        >
          <Volume2 size={18} /> {sound ? "Sound on" : "Sound off"}
        </button>
      </div>

      <div className="mt-5 inline-flex rounded-xl bg-white border border-line p-1">
        {(
          [
            ["queue", "To print", groups.queue.length],
            ["ready", "Ready for pickup", groups.ready.length],
            ["done", "Done today", groups.done.length],
          ] as const
        ).map(([k, l, n]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`h-9 px-3 sm:px-4 rounded-lg text-sm font-medium transition ${tab === k ? "bg-ink text-white" : "text-ink-2"}`}
          >
            {l}
            <span className={`ml-1.5 tabular-nums ${tab === k ? "text-brand-2" : "text-muted"}`}>{n}</span>
          </button>
        ))}
      </div>

      {!jobs ? (
        <div className="mt-10 grid place-items-center">
          <Loader2 className="animate-spin text-brand" />
        </div>
      ) : groups[tab].length === 0 ? (
        <Empty tab={tab} />
      ) : (
        <div className="mt-4 grid md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
          {groups[tab].map((j, i) => (
            <JobCard key={j.id} job={j} position={tab === "queue" ? i + 1 : null} onChanged={load} />
          ))}
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="card px-4 h-[62px] flex flex-col justify-center min-w-[92px]">
      <span className="text-xs text-muted">{label}</span>
      <span className="font-display text-xl font-bold tabular-nums">{value}</span>
    </div>
  );
}

function Empty({ tab }: { tab: Tab }) {
  return (
    <div className="mt-6 card p-10 text-center">
      <Printer className="mx-auto text-muted" size={34} />
      <p className="mt-3 font-semibold">
        {tab === "queue" ? "No prints waiting" : tab === "ready" ? "Nothing waiting for pickup" : "No finished orders yet today"}
      </p>
      {tab === "queue" && <p className="mt-1 text-sm text-muted">New orders pop up here by themselves. Keep this page open.</p>}
    </div>
  );
}

/** Files with the same printer settings are printed together in one go. */
function batchesOf(items: OrderItem[]) {
  const files = items.filter((i) => i.kind === "file");
  const map = new Map<string, OrderItem[]>();
  for (const f of files) {
    const k = `${f.color ? "Colour" : "B/W"} · ${f.duplex ? "Both sides" : "One side"} · ${f.paper}`;
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(f);
  }
  return [...map.entries()].map(([label, list]) => ({
    label,
    color: list[0].color,
    duplex: list[0].duplex,
    items: list,
    sheets: list.reduce((a, f) => a + f.copies * Math.ceil((f.printed_pages ?? 0) / (f.duplex ? 2 : 1)), 0),
  }));
}

/** The customer's documents in the order they chose. B/W and colour pages of one document share a position. */
function documentsOf(items: OrderItem[]) {
  const map = new Map<number, OrderItem[]>();
  for (const f of items.filter((i) => i.kind === "file").sort((a, b) => a.position - b.position)) {
    map.set(f.position, [...(map.get(f.position) ?? []), f]);
  }
  return [...map.values()];
}

function JobCard({ job, position, onChanged }: { job: Job; position: number | null; onChanged: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [printed, setPrinted] = useState<Set<string>>(new Set());
  const [err, setErr] = useState("");
  const batches = batchesOf(job.items);
  const docs = documentsOf(job.items);
  const docNo = new Map(docs.map((d, i) => [d[0].position, i + 1]));
  // one file with everything in order is possible when only the colour differs
  const canPrintInOrder = batches.length > 1 && new Set(batches.map((b) => `${b.duplex}${b.items[0].paper}`)).size === 1;
  const services = job.items.filter((i) => i.kind === "service");
  const paid = job.payment_status === "paid";
  // Cash and UPI orders: nothing prints until the owner confirms the money arrived.
  const cashPending =
    (job.payment_method === "counter" || job.payment_method === "upi") && !paid && job.status !== "completed" && job.status !== "cancelled";
  const isUpi = job.payment_method === "upi";
  const active = job.status === "queued" || job.status === "printing";
  const filesGone = !!job.files_deleted_at;
  const minutes = Math.max(0, Math.round((Date.now() - new Date(job.submitted_at ?? job.created_at).getTime()) / 60000));

  const update = async (patch: Partial<Order>) => {
    const { error } = await supabaseBrowser().from("orders").update(patch).eq("id", job.id);
    if (error) throw error;
  };



  const act = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setErr("");
    try {
      await fn();
      onChanged();
    } catch (e) {
      console.error(e);
      setErr((e as Error).message || "Something went wrong");
    } finally {
      setBusy(null);
    }
  };

  const download = async (it: OrderItem) => {
    const { data, error } = await supabaseBrowser().storage.from("jobs").download(it.file_path!);
    if (error || !data) throw new Error(`Couldn't open “${it.file_name}”. The file may have been deleted.`);
    return data;
  };

  /** Everything in the customer's order for a colour printer. B/W pages are turned grey. */
  const printInOrder = () =>
    act("print-all", async () => {
      const parts: PrintPart[] = [];
      for (const d of docs) {
        const pagesOf = (it: OrderItem) => parsePageRange(it.page_range ?? "", it.page_count ?? 0) ?? [];
        const all = d.length === 1 ? pagesOf(d[0]) : d.flatMap(pagesOf).sort((a, b) => a - b);
        parts.push({
          bytes: await (await download(d[0])).arrayBuffer(),
          pages: all,
          copies: d[0].copies,
          duplex: d[0].duplex,
          grey: new Set(d.filter((it) => !it.color).flatMap(pagesOf)),
        });
      }
      // same number of copies everywhere → print whole sets: 1,2,3 then 1,2,3
      const n = parts[0].copies;
      const sets = parts.every((p) => p.copies === n) ? Array.from({ length: n }, () => parts.map((p) => ({ ...p, copies: 1 }))).flat() : parts;
      printPdfBytes(await buildPrintPdf(sets));
      setPrinted(new Set(batches.map((b) => b.label)));
      if (job.status === "queued") await update({ status: "printing", printed_at: new Date().toISOString() });
    });

  const print = (b: ReturnType<typeof batchesOf>[number]) =>
    act("print-" + b.label, async () => {
      const parts: PrintPart[] = [];
      for (const it of b.items) {
        const data = await download(it);
        const pages = parsePageRange(it.page_range ?? "", it.page_count ?? 0) ?? [];
        parts.push({ bytes: await data.arrayBuffer(), pages, copies: it.copies, duplex: it.duplex });
      }
      const pdf = await buildPrintPdf(parts);
      printPdfBytes(pdf);
      setPrinted((s) => new Set(s).add(b.label));
      if (job.status === "queued") await update({ status: "printing", printed_at: new Date().toISOString() });
    });

  const allPrinted = batches.every((b) => printed.has(b.label)) || job.status === "printing";

  return (
    <article
      className={`card overflow-hidden animate-pop ${job.status === "queued" ? "ring-2 ring-brand/0" : ""} ${
        job.status === "cancelled" ? "opacity-60" : ""
      }`}
    >
      {/* Head */}
      <div className="flex items-start gap-3 p-4 pb-3">
        <div
          className={`grid place-items-center min-w-14 h-14 px-2 rounded-2xl font-display text-2xl font-extrabold tabular-nums ${
            job.status === "ready" ? "bg-brand text-white" : job.status === "printing" ? "bg-mint text-brand-dark" : "bg-ink text-white"
          }`}
        >
          {position ?? (job.status === "ready" ? <BellRing size={24} /> : job.status === "cancelled" ? <XCircle size={24} /> : <CheckCircle2 size={24} />)}
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-[17px] truncate">{job.customer_name}</p>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            <span className="inline-flex items-center gap-1">
              <Clock size={12} /> {minutes < 1 ? "just now" : minutes < 60 ? `${minutes} min ago` : `${Math.round(minutes / 60)} h ago`}
            </span>
            <span className="inline-flex items-center gap-1">
              {job.source === "remote" ? <Home size={12} /> : <Store size={12} />}
              {job.source === "remote" ? "From home" : "In shop"}
            </span>
            {job.customer_phone && (
              <a href={`tel:${job.customer_phone}`} className="inline-flex items-center gap-1 text-ink-2">
                <Phone size={12} /> {job.customer_phone}
              </a>
            )}
          </div>
        </div>
        <div className="text-right">
          <p className="font-display text-xl font-bold">{rupees(job.total)}</p>
          <PayBadge job={job} />
        </div>
      </div>

      {job.note && <p className="mx-4 mb-3 rounded-lg bg-warn-bg text-warn text-sm px-3 py-2">“{job.note}”</p>}

      {/* Print batches */}
      {cashPending && (
        <div className="mx-4 mb-3 rounded-xl bg-warn-bg border border-warn/20 p-3">
          <p className="text-sm font-semibold text-warn">
            {isUpi ? "UPI order · print only after the money reaches you" : "Cash order · print only after the customer pays"}
          </p>
          <p className="text-xs text-ink-2 mt-0.5">
            {isUpi
              ? `${job.payment_status === "claimed" ? `${job.customer_name} says they paid. ` : ""}Check your UPI app for ${rupees(job.total)} from ${job.customer_name}${job.queue_no ? ` (note: Xero order #${job.queue_no})` : ""}.`
              : `Ask for ${job.customer_name} at the counter and collect the cash first.`}
          </p>
          <button
            className="btn-dark w-full mt-2"
            disabled={!!busy}
            onClick={() => act("paid", () => update({ payment_status: "paid", paid_at: new Date().toISOString() }))}
          >
            {busy === "paid" ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />} Got{" "}
            {rupees(job.total)} {isUpi ? "on UPI" : "cash"} · unlock PRINT
          </button>
        </div>
      )}

      {batches.length > 1 && (
        <p className="mx-4 mb-2 text-xs text-ink-2">
          {batches.length} prints for this customer.{" "}
          {docs.length > 1 ? "Numbers show the order to put the files in." : "Put the pages back in order after printing."}
        </p>
      )}
      {batches.map((b) => (
        <div key={b.label} className="mx-4 mb-3 rounded-xl border border-line overflow-hidden">
          <div className={`px-3 py-2 flex items-center justify-between text-sm font-semibold ${b.color ? "bg-[#fdf2f8] text-[#9d174d]" : "bg-paper text-ink"}`}>
            <span>{b.label}</span>
            <span className="text-xs font-medium opacity-80">
              {b.sheets} sheet{b.sheets !== 1 ? "s" : ""}
            </span>
          </div>
          <ul className="px-3 py-2 space-y-1 text-sm">
            {b.items.map((it) => (
              <li key={it.id} className="flex items-center gap-2">
                {docs.length > 1 ? (
                  <span className="grid place-items-center size-5 shrink-0 rounded-full bg-ink text-white text-[11px] font-bold">{docNo.get(it.position)}</span>
                ) : (
                  <FileText size={14} className="text-muted shrink-0" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{it.file_name}</span>
                  {(it.page_range || it.detail) && (
                    <span className="block text-xs text-muted">{[it.page_range && `pages ${it.page_range}`, it.detail].filter(Boolean).join(" · ")}</span>
                  )}
                </span>
                <span className="text-muted tabular-nums whitespace-nowrap">
                  {it.printed_pages}p × {it.copies}
                </span>
              </li>
            ))}
          </ul>
          {job.status !== "completed" && job.status !== "cancelled" && (
            <div className="px-3 pb-3">
              <button
                className={`${printed.has(b.label) ? "btn-ghost" : "btn-primary btn-lg"} w-full`}
                onClick={() => print(b)}
                disabled={!!busy || filesGone || cashPending}
              >
                {busy === "print-" + b.label ? (
                  <Loader2 size={18} className="animate-spin" />
                ) : printed.has(b.label) ? (
                  <RotateCcw size={16} />
                ) : (
                  <Printer size={20} />
                )}
                {filesGone
                  ? "Files deleted"
                  : cashPending
                    ? isUpi
                      ? "Confirm UPI to print"
                      : "Collect cash to print"
                    : printed.has(b.label)
                      ? "Print again"
                      : "PRINT"}
              </button>
              {!printed.has(b.label) && (b.color || b.duplex) && (
                <p className="mt-1.5 text-[11px] text-muted text-center">
                  In the print window choose: {[b.color && "Colour", b.duplex && "Two-sided"].filter(Boolean).join(" + ")}
                </p>
              )}
            </div>
          )}
        </div>
      ))}

      {canPrintInOrder && active && !filesGone && !cashPending && (
        <div className="mx-4 mb-3">
          <button className="btn-ghost w-full" onClick={printInOrder} disabled={!!busy}>
            {busy === "print-all" ? <Loader2 size={16} className="animate-spin" /> : <Printer size={16} />} Print all in order on the colour printer
          </button>
          <p className="mt-1 text-[11px] text-muted text-center">B/W pages come out grey. Choose Colour in the print window.</p>
        </div>
      )}

      {services.length > 0 && (
        <div className="mx-4 mb-3 rounded-xl bg-mint-2 border border-brand/15 px-3 py-2">
          <p className="text-xs font-semibold text-brand-dark uppercase tracking-wide">Also do</p>
          <ul className="mt-1 text-sm space-y-0.5">
            {services.map((s) => (
              <li key={s.id} className="flex justify-between gap-3">
                <span className="min-w-0">
                  {s.service_name}
                  {s.detail && <span className="block text-xs text-muted truncate">{s.detail}</span>}
                </span>
                <b>× {s.qty}</b>
              </li>
            ))}
          </ul>
        </div>
      )}

      {err && <p className="mx-4 mb-3 text-sm text-danger">{err}</p>}

      {/* Actions */}
      {job.status !== "completed" && job.status !== "cancelled" && (
        <div className="border-t border-line p-3 flex flex-wrap gap-2 bg-paper/60">
          {!paid && !cashPending && (
            <button
              className="btn-ghost h-10 text-sm"
              disabled={!!busy}
              onClick={() => act("paid", () => update({ payment_status: "paid", paid_at: new Date().toISOString() }))}
            >
              <CheckCircle2 size={16} /> Got {rupees(job.total)}
            </button>
          )}
          {active && (
            <button
              className={`${allPrinted ? "btn-dark" : "btn-ghost"} h-10 text-sm`}
              disabled={!!busy}
              onClick={() => act("ready", () => update({ status: "ready", ready_at: new Date().toISOString() }))}
            >
              <BellRing size={16} /> Mark ready
            </button>
          )}
          {job.status === "ready" && (
            <button
              className="btn-primary h-10 text-sm flex-1"
              disabled={!!busy}
              onClick={() =>
                act("done", async () => {
                  if (!paid && !confirm(`Collect ${rupees(job.total)} from ${job.customer_name}. Mark as paid and handed over?`)) return;
                  const res = await fetch(`/api/owner/orders/${job.id}/complete`, { method: "POST" });
                  const j = await res.json().catch(() => ({}));
                  if (!res.ok) throw new Error(j.error || "Couldn't complete");
                })
              }
            >
              {busy === "done" ? <Loader2 size={16} className="animate-spin" /> : <PackageCheck size={16} />} Handed over to {job.customer_name}
            </button>
          )}
          <button
            className="h-10 px-3 text-sm text-muted hover:text-danger ml-auto"
            disabled={!!busy}
            onClick={() =>
              act("cancel", async () => {
                const online = job.payment_method === "online" && paid;
                const msg = online
                  ? `Cancel ${job.customer_name}'s order? ${rupees(job.total)} will be refunded to them automatically.`
                  : `Cancel ${job.customer_name}'s order?${paid ? `\nRemember to return ${rupees(job.total)}.` : ""}`;
                if (!confirm(msg)) return;
                const res = await fetch(`/api/owner/orders/${job.id}/cancel`, { method: "POST" });
                const j = await res.json().catch(() => ({}));
                if (!res.ok) throw new Error(j.error || "Couldn't cancel");
              })
            }
          >
            <XCircle size={16} className="inline mr-1" />
            Cancel
          </button>
        </div>
      )}
      {(job.status === "completed" || job.status === "cancelled") && (
        <p className="border-t border-line px-4 py-2.5 text-xs text-muted">
          {job.status === "completed" ? "Handed over" : "Cancelled"}
          {job.files_deleted_at ? " · files deleted" : ""}
          {job.payout_status === "processed" && ` · ${rupees(job.shop_amount)} sent to your UPI`}
          {(job.payout_status === "queued" || job.payout_status === "processing" || job.payout_status === "pending") &&
            ` · ${rupees(job.shop_amount)} on its way to your UPI`}
          {(job.payout_status === "failed" || job.payout_status === "reversed" || job.payout_status === "rejected") &&
            " · payout failed, Xero will retry"}
        </p>
      )}
    </article>
  );
}

function PayBadge({ job }: { job: Job }) {
  if (job.payment_status === "refunded") return <span className="pill bg-slate-100 text-muted mt-1">Refunded</span>;
  if (job.payment_status === "paid" && job.payment_method === "online")
    return (
      <span className="pill bg-mint text-brand-dark mt-1" title={`You get ${rupees(job.shop_amount)} after Xero's fee`}>
        Paid online
      </span>
    );
  if (job.payment_status === "paid")
    return <span className="pill bg-mint text-brand-dark mt-1">{job.payment_method === "counter" ? "Paid cash" : job.payment_method === "upi" ? "Paid UPI" : "Paid"}</span>;
  if (job.payment_status === "claimed")
    return (
      <span className="pill bg-warn-bg text-warn mt-1" title="Customer says they paid by UPI. Check your UPI app.">
        Says paid · check UPI
      </span>
    );
  if (job.payment_method === "counter") return <span className="pill bg-warn-bg text-warn mt-1">Cash · not paid yet</span>;
  return <span className="pill bg-slate-100 text-muted mt-1">UPI · not paid yet</span>;
}
