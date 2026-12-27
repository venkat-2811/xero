"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BellRing,
  CheckCircle2,
  Clock,
  FileText,
  Home,
  Loader2,
  Phone,
  Printer,
  RotateCcw,
  Store,
  Volume2,
  XCircle,
} from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { parsePageRange, rupees } from "@/lib/pricing";
import type { PrintPart } from "@/lib/pdf-client";
import { FriendlyError } from "@/lib/pdf-errors";
import type { Order, OrderItem } from "@/lib/types";
import { useOwner, useShop } from "./OwnerContext";
import { Toggle } from "./ShopForm";

type Job = Order & { items: OrderItem[] };
type Tab = "queue" | "ready" | "done";

const WITH_ITEMS = "*,items:order_items(*)";
const toJob = (o: Job): Job => ({ ...o, total: Number(o.total) });

/** Downloads kept in memory while their order is on screen: PRINT is instant and "Print again" costs nothing. */
const fileCache = new Map<string, Promise<ArrayBuffer>>();
function openFile(it: OrderItem) {
  const path = it.file_path!;
  let hit = fileCache.get(path);
  if (!hit) {
    hit = (async () => {
      const { data, error } = await supabaseBrowser().storage.from("jobs").download(path);
      if (error || !data) throw new FriendlyError(`Couldn't open “${it.file_name}”. The file may have been deleted.`);
      return (data as Blob).arrayBuffer();
    })();
    fileCache.set(path, hit);
    hit.catch(() => fileCache.delete(path)); // try again next time
  }
  return hit;
}

const loadPdfTools = () => import("@/lib/pdf-client");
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

  // Taps the server hasn't confirmed yet. They stay on screen even if fresh data arrives in between.
  const waiting = useRef(new Map<string, Partial<Order>>());
  const [problem, setProblem] = useState("");

  const show = useCallback((next: Job[]) => {
    // sound and vibration for new orders
    const queued = next.filter((o) => o.status === "queued").map((o) => o.id);
    if (seen.current && queued.some((id) => !seen.current!.has(id))) {
      if (soundRef.current) beep();
      navigator.vibrate?.(200);
    }
    seen.current = new Set([...(seen.current ?? []), ...next.map((o) => o.id)]);
    setJobs(next.map((o) => ({ ...o, ...waiting.current.get(o.id) })));
  }, []);

  const loadNo = useRef(0);
  const loading = useRef(false);
  const load = useCallback(async () => {
    const mine = ++loadNo.current;
    loading.current = true;
    const sb = supabaseBrowser();
    const [active, done] = await Promise.all([
      sb
        .from("orders")
        .select(WITH_ITEMS)
        .eq("shop_id", shop.id)
        .in("status", ["queued", "printing", "ready"])
        .order("submitted_at")
        .order("position", { referencedTable: "order_items" }),
      sb
        .from("orders")
        .select(WITH_ITEMS)
        .eq("shop_id", shop.id)
        .in("status", ["completed", "cancelled"])
        .eq("queue_date", today())
        .order("submitted_at", { ascending: false })
        .order("position", { referencedTable: "order_items" })
        .limit(100),
    ]);
    if (mine !== loadNo.current) return; // a newer load is on its way
    loading.current = false;
    if (active.error || done.error) return setProblem("Can't reach Xero. Check your internet; this page keeps trying.");
    setProblem((p) => (p.startsWith("Can't reach") ? "" : p));
    show([...(active.data ?? []), ...(done.data ?? [])].map(toJob));
  }, [shop.id, show]);

  const jobsRef = useRef<Job[] | null>(null);
  jobsRef.current = jobs;
  const live = useRef(false); // the live connection is up, so changes reach us by themselves

  /** Adds just the orders we haven't seen, instead of loading the whole queue again. */
  const addNew = useCallback(
    async (ids: string[]) => {
      const { data, error } = await supabaseBrowser()
        .from("orders")
        .select(WITH_ITEMS)
        .in("id", ids)
        .order("submitted_at")
        .order("position", { referencedTable: "order_items" });
      if (error || !jobsRef.current || loading.current) return load();
      const fresh = (data ?? []).map(toJob);
      const have = new Set(fresh.map((o: Job) => o.id));
      show([...jobsRef.current.filter((j) => !have.has(j.id)), ...fresh]);
    },
    [load, show]
  );

  useEffect(() => {
    load();
    const sb = supabaseBrowser();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let last = Date.now();
    const unseen = new Set<string>();
    const channel = sb
      .channel(`orders-${shop.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "orders", filter: `shop_id=eq.${shop.id}` },
        (e: { eventType: string; new: Partial<Order> }) => {
          const row = e.new;
          const known = e.eventType === "UPDATE" && row.id && jobsRef.current?.some((j) => j.id === row.id);
          if (known) {
            // the change itself is in the message, no need to load the whole queue again
            if (loading.current) void load(); // …unless an older copy is on its way
            setJobs((js) => js && js.map((j) => (j.id === row.id ? { ...j, ...row, total: Number(row.total ?? j.total), ...waiting.current.get(j.id) } : j)));
          } else {
            if (!row.id) return; // deleted drafts
            unseen.add(row.id);
            clearTimeout(timer);
            timer = setTimeout(() => {
              const ids = [...unseen].slice(0, 100);
              unseen.clear();
              void addNew(ids);
            }, 250); // many new orders at once are loaded together
          }
        }
      )
      .subscribe((state: string) => {
        const up = state === "SUBSCRIBED";
        if (up && !live.current) void load(); // just connected: catch up on anything missed
        live.current = up;
      });
    // Safety net: every 20 seconds without the live connection, every 3 minutes with it
    const poll = setInterval(() => {
      if (Date.now() - last < (live.current ? 180_000 : 20_000)) return;
      last = Date.now();
      void load();
    }, 5000);
    const onVis = () => {
      if (document.visibilityState !== "visible" || (live.current && Date.now() - last < 60_000)) return;
      last = Date.now();
      void load();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(poll);
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVis);
      sb.removeChannel(channel);
    };
  }, [load, addNew, shop.id]);

  /** Shows the change at once, saves it behind the scenes, and puts it back with a message if saving fails. */
  const change = useCallback(
    async (job: Job, patch: Partial<Order>, save: () => Promise<void>) => {
      waiting.current.set(job.id, { ...waiting.current.get(job.id), ...patch });
      setProblem("");
      setJobs((js) => js && js.map((j) => (j.id === job.id ? { ...j, ...patch } : j)));
      const settle = () => {
        // drop only this tap; another one on the same order may still be on its way
        const rest = { ...waiting.current.get(job.id) } as Record<string, unknown>;
        for (const [k, v] of Object.entries(patch)) if (rest[k] === v) delete rest[k];
        if (Object.keys(rest).length) waiting.current.set(job.id, rest as Partial<Order>);
        else waiting.current.delete(job.id);
      };
      try {
        await save();
        // from here on it's simply how the order is; the live connection confirms it
        if (!live.current || loading.current) void load();
        settle();
      } catch (e) {
        console.error(e);
        settle();
        const undo = Object.fromEntries(Object.keys(patch).map((k) => [k, job[k as keyof Job]]));
        setJobs((js) => js && js.map((j) => (j.id === job.id ? { ...j, ...undo } : j)));
        setProblem(`${job.customer_name}'s order wasn't saved, so it's back as it was. ${e instanceof FriendlyError ? e.message : "Check your internet and try again."}`);
        void load();
      }
    },
    [load]
  );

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
              setShop({ ...shop, is_open: v });
              const { data, error } = await supabaseBrowser().from("shops").update({ is_open: v }).eq("id", shop.id).select("*").single();
              if (data) setShop(data);
              if (error) {
                setShop(shop);
                setProblem(`Couldn't ${v ? "open" : "close"} the shop. Check your internet and try again.`);
              }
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

      {problem && (
        <p role="alert" className="mt-4 rounded-xl bg-[#fef2f2] px-4 py-3 text-sm font-medium text-danger">
          {problem}
        </p>
      )}

      {!jobs ? (
        <div className="mt-10 grid place-items-center">
          <Loader2 className="animate-spin text-brand" />
        </div>
      ) : groups[tab].length === 0 ? (
        <Empty tab={tab} />
      ) : (
        <div className="mt-4 grid md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
          {groups[tab].map((j, i) => (
            <JobCard key={j.id} job={j} position={tab === "queue" ? i + 1 : null} onChange={change} />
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

type Change = (job: Job, patch: Partial<Order>, save: () => Promise<void>) => Promise<void>;

/** The same card is only drawn again when its own order changes, so a long queue stays smooth. */
const JobCard = memo(function JobCard({ job, position, onChange }: { job: Job; position: number | null; onChange: Change }) {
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
    } catch (e) {
      console.error(e);
      setErr((e as Error).message || "Something went wrong");
    } finally {
      setBusy(null);
    }
  };

  const mark = (patch: Partial<Order>) => onChange(job, patch, () => update(patch));
  const gotMoney = () => mark({ payment_status: "paid", paid_at: new Date().toISOString() });
  const nowPrinting = () => {
    if (job.status === "queued") void mark({ status: "printing", printed_at: new Date().toISOString() });
  };
  const callServer = async (what: "cancel") => {
    const res = await fetch(`/api/owner/orders/${job.id}/${what}`, { method: "POST" });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new FriendlyError(j.error || "Please try again.");
  };

  // Paid and near the front: fetch the files now, so PRINT opens straight away
  const getReady = active && paid && !filesGone && position != null && position <= 3;
  const files = job.items.filter((i) => i.kind === "file" && i.file_path);
  const paths = files.map((f) => f.file_path).join("|");
  useEffect(() => {
    if (!getReady) return;
    void loadPdfTools();
    for (const f of files) openFile(f).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [getReady, paths]);
  const over = job.status === "completed" || job.status === "cancelled";
  useEffect(() => {
    if (over) for (const p of paths.split("|")) fileCache.delete(p);
  }, [over, paths]);

  /** Everything in the customer's order for a colour printer. B/W pages are turned grey. */
  const printInOrder = () =>
    act("print-all", async () => {
      const parts: PrintPart[] = [];
      for (const d of docs) {
        const pagesOf = (it: OrderItem) => parsePageRange(it.page_range ?? "", it.page_count ?? 0) ?? [];
        const all = d.length === 1 ? pagesOf(d[0]) : d.flatMap(pagesOf).sort((a, b) => a - b);
        parts.push({
          bytes: await openFile(d[0]),
          pages: all,
          copies: d[0].copies,
          duplex: d[0].duplex,
          grey: new Set(d.filter((it) => !it.color).flatMap(pagesOf)),
        });
      }
      // same number of copies everywhere → print whole sets: 1,2,3 then 1,2,3
      const n = parts[0].copies;
      const sets = parts.every((p) => p.copies === n) ? Array.from({ length: n }, () => parts.map((p) => ({ ...p, copies: 1 }))).flat() : parts;
      const { buildPrintPdf, printPdfBytes } = await loadPdfTools();
      printPdfBytes(await buildPrintPdf(sets));
      setPrinted(new Set(batches.map((b) => b.label)));
      nowPrinting();
    });

  const print = (b: ReturnType<typeof batchesOf>[number]) =>
    act("print-" + b.label, async () => {
      const parts: PrintPart[] = [];
      const bytes = await Promise.all(b.items.map(openFile));
      for (const [i, it] of b.items.entries()) {
        const pages = parsePageRange(it.page_range ?? "", it.page_count ?? 0) ?? [];
        parts.push({ bytes: bytes[i], pages, copies: it.copies, duplex: it.duplex });
      }
      const { buildPrintPdf, printPdfBytes } = await loadPdfTools();
      const pdf = await buildPrintPdf(parts);
      printPdfBytes(pdf);
      setPrinted((s) => new Set(s).add(b.label));
      nowPrinting();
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
            onClick={gotMoney}
          >
            <CheckCircle2 size={16} /> Got{" "}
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
              onClick={gotMoney}
            >
              <CheckCircle2 size={16} /> Got {rupees(job.total)}
            </button>
          )}
          {active && (
            <button
              className={`${allPrinted ? "btn-dark" : "btn-ghost"} h-10 text-sm`}
              disabled={!!busy || !paid}
              title={paid ? undefined : "Confirm the money first"}
              onClick={() => mark({ status: "ready", ready_at: new Date().toISOString() })}
            >
              <BellRing size={16} /> Mark ready
            </button>
          )}
          {job.status === "ready" && (
            <p className="flex-1 min-w-[180px] self-center text-sm text-ink-2">
              {paid ? (
                <>
                  Give it to <b>{job.customer_name}</b>. They tap <b>COLLECTED</b> on their phone.
                </>
              ) : (
                "Take the money first."
              )}
            </p>
          )}
          <button
            className="h-10 px-3 text-sm text-muted hover:text-danger ml-auto"
            disabled={!!busy}
            onClick={() => {
              const online = job.payment_method === "online" && paid;
              const msg = online
                ? `Cancel ${job.customer_name}'s order? ${rupees(job.total)} will be refunded to them automatically.`
                : `Cancel ${job.customer_name}'s order?${paid ? `\nRemember to return ${rupees(job.total)}.` : ""}`;
              if (!confirm(msg)) return;
              // a refund has to really happen before we say it's done
              if (online) void act("cancel", () => callServer("cancel"));
              else void onChange(job, { status: "cancelled" }, () => callServer("cancel"));
            }}
          >
            <XCircle size={16} className="inline mr-1" />
            Cancel
          </button>
        </div>
      )}
      {(job.status === "completed" || job.status === "cancelled") && (
        <p className="border-t border-line px-4 py-2.5 text-xs text-muted">
          {job.status === "completed" ? "Collected" : "Cancelled"}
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
});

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
