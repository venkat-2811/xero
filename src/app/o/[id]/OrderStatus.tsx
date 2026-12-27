"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { BellRing, Check, CheckCircle2, Clock, CreditCard, Loader2, MapPin, Navigation, Phone, Printer, ShieldCheck, User, XCircle } from "lucide-react";
import { payWithRazorpay } from "@/lib/razorpay-client";
import { Logo } from "@/components/Logo";
import { rupees } from "@/lib/pricing";
import { directionsUrl } from "@/lib/geo";
import type { Order, PublicShop } from "@/lib/types";

type Item = {
  id: string;
  kind: "file" | "service";
  file_name: string | null;
  printed_pages: number | null;
  page_range: string | null;
  detail: string | null;
  color: boolean;
  duplex: boolean;
  paper: string;
  copies: number;
  service_name: string | null;
  qty: number;
  amount: number;
};
export type Data = { order: Order; shop: PublicShop; items: Item[]; ahead: number; aheadPrinting: number };

const STEPS = [
  { key: "queued", label: "In queue", icon: Clock },
  { key: "printing", label: "Printing", icon: Printer },
  { key: "ready", label: "Ready", icon: BellRing },
  { key: "completed", label: "Collected", icon: CheckCircle2 },
] as const;

export default function OrderStatus({ id, token, first }: { id: string; token: string; first: Data | null }) {
  const [data, setData] = useState<Data | null>(first);
  const [error, setError] = useState("");
  const [qr, setQr] = useState("");
  const [paying, setPaying] = useState(false);
  const [payErr, setPayErr] = useState("");
  const lastStatus = useRef<string | null>(first?.order.status ?? null);
  const waiting = useRef<Partial<Order> | null>(null); // a tap the server hasn't confirmed yet

  const latest = useRef(data);
  latest.current = data;
  const load = useCallback(async () => {
    try {
      // after the first time, ask only for what can change
      const old = latest.current;
      const res = await fetch(`/api/orders/${id}?t=${encodeURIComponent(token)}${old ? "&pulse" : ""}`, { cache: "no-store" });
      const got = await res.json();
      if (!res.ok) throw new Error(got.error);
      const json: Data = old ? { ...old, ...got, order: { ...old.order, ...got.order } } : got;
      setData(waiting.current ? { ...json, order: { ...json.order, ...waiting.current } } : json);
      setError("");
      const st = json.order.status;
      if (lastStatus.current && lastStatus.current !== st && st === "ready") {
        navigator.vibrate?.([200, 100, 200]);
        try {
          const ctx = new AudioContext();
          const o = ctx.createOscillator();
          o.frequency.value = 880;
          o.connect(ctx.destination);
          o.start();
          o.stop(ctx.currentTime + 0.25);
        } catch {}
        if (typeof Notification !== "undefined" && Notification.permission === "granted") new Notification("Your prints are ready!", { body: json.shop.name });
      }
      lastStatus.current = st;
      document.title =
        st === "ready" ? "✅ Ready! · Xero" : st === "queued" ? `${ordinal(json.ahead + 1)} in line · Xero` : "Your order · Xero";
    } catch (e) {
      setError((e as Error).message || "Couldn't load your order.");
    }
  }, [id, token]);

  // Check often when something is about to happen, rarely when it isn't, and stop when the order is over.
  const st = data?.order.status;
  const every =
    st === "completed" || st === "cancelled"
      ? 0
      : st === "ready"
        ? 20000
        : st === "queued" && data!.ahead > 3
          ? 12000
          : 5000;
  const hasData = !!data;
  useEffect(() => {
    if (!hasData) load();
  }, [hasData, load]);
  useEffect(() => {
    if (!every) return;
    const seen = () => document.visibilityState === "visible";
    const t = setInterval(() => seen() && load(), every);
    const onVis = () => seen() && load();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [load, every]);

  /** Shows the change at once; puts it back with a message if the server says no. */
  const tap = async (path: "claim" | "cancel" | "collected", patch: Partial<Order>) => {
    const before = data;
    waiting.current = patch;
    setPayErr("");
    setData((d) => d && { ...d, order: { ...d.order, ...patch } });
    try {
      const res = await fetch(`/api/orders/${id}/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "That didn't go through. Please try again.");
      waiting.current = null;
    } catch (e) {
      waiting.current = null;
      setData(before);
      setPayErr(e instanceof TypeError ? "No internet connection. Please try again." : (e as Error).message);
    }
    void load();
  };

  const upiLink =
    data?.shop.upi_id && data.order.payment_method === "upi" && ["pending", "claimed"].includes(data.order.payment_status)
      ? `upi://pay?pa=${encodeURIComponent(data.shop.upi_id)}&pn=${encodeURIComponent(data.shop.name)}&am=${Number(
          data.order.total
        ).toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Xero order ${data.order.queue_no ? "#" + data.order.queue_no + " " : ""}${data.order.customer_name ?? ""}`.slice(0, 50))}`
      : null;

  useEffect(() => {
    if (upiLink) import("qrcode").then((m) => m.default.toDataURL(upiLink, { margin: 1, width: 360 })).then(setQr);
  }, [upiLink]);

  if (error && !data) {
    return (
      <main className="min-h-dvh grid place-items-center p-6 text-center">
        <div>
          <XCircle className="mx-auto text-danger" size={40} />
          <p className="mt-3 font-semibold">{error}</p>
          <Link href="/shops" className="btn-ghost mt-5">
            Find a shop
          </Link>
        </div>
      </main>
    );
  }
  if (!data) {
    return (
      <main className="min-h-dvh grid place-items-center">
        <Loader2 className="animate-spin text-brand" size={32} />
      </main>
    );
  }

  const { order, shop, items, ahead, aheadPrinting } = data;
  const stepIdx = STEPS.findIndex((s) => s.key === order.status);
  const cancelled = order.status === "cancelled";
  const ready = order.status === "ready";
  const done = order.status === "completed";
  const needsPay = order.payment_method === "upi" && order.payment_status === "pending" && !cancelled;
  const awaitingOnline = order.status === "awaiting_payment";

  const payOnline = async () => {
    setPaying(true);
    setPayErr("");
    try {
      const res = await fetch(`/api/orders/${id}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const opts = await res.json();
      if (!res.ok) throw new Error(opts.error || "Couldn't start payment");
      await payWithRazorpay(id, token, opts);
      await load();
    } catch (e) {
      setPayErr((e as Error).message);
    } finally {
      setPaying(false);
    }
  };

  return (
    <main className="min-h-dvh bg-paper pb-10">
      <header className="bg-white border-b border-line">
        <div className="mx-auto max-w-md px-4 h-14 flex items-center justify-between">
          <Logo size={24} href="/shops" />
          <span className="text-sm text-muted truncate max-w-[55%]">{shop.name}</span>
        </div>
      </header>

      <div className="mx-auto max-w-md px-4 pt-5 space-y-4">
        {/* Live queue */}
        {awaitingOnline ? (
          <section className="rounded-3xl p-6 text-center bg-warn-bg">
            <CreditCard className="mx-auto text-warn" size={30} />
            <p className="mt-2 font-display text-2xl font-bold text-ink">Pay {rupees(order.total)} to join the queue</p>
            <p className="mt-1 text-sm text-ink-2">Your order is saved. It goes to the shop as soon as you pay.</p>
            <button className="btn-primary btn-lg w-full mt-4" onClick={payOnline} disabled={paying}>
              {paying ? <Loader2 size={18} className="animate-spin" /> : <CreditCard size={18} />} Pay now
            </button>
            {payErr && <p className="mt-2 text-sm text-danger">{payErr}</p>}
          </section>
        ) : (
          <section
            className={`relative overflow-hidden rounded-3xl p-6 text-center text-white ${
              cancelled ? "bg-slate-500" : ready || done ? "bg-brand" : "bg-ink"
            }`}
          >
            <div className="absolute -right-10 -top-10 size-40 rounded-full bg-white/5" />
            {order.status === "queued" && (
              <>
                <p className="text-sm uppercase tracking-[0.2em] opacity-75">Live queue</p>
                <p className="mt-2 font-display font-extrabold text-[64px] leading-none">
                  {ahead === 0 ? "You're next" : ordinal(ahead + 1)}
                </p>
                {ahead > 0 && <p className="mt-1 text-lg font-semibold">in line</p>}
                <QueueStrip ahead={ahead} printing={aheadPrinting} />
                <p className="mt-3 text-sm text-slate-300">
                  {ahead === 0
                    ? "The shop will print your order next."
                    : `${ahead} ${ahead > 1 ? "people" : "person"} before you${aheadPrinting ? " · 1 printing now" : ""}`}
                </p>
              </>
            )}
            {order.status === "printing" && (
              <>
                <Printer className="mx-auto" size={44} />
                <p className="mt-3 font-display text-3xl font-bold">Printing your order</p>
                <p className="mt-1 text-slate-300">Almost there — head to the counter.</p>
              </>
            )}
            {ready && (
              <>
                <BellRing className="mx-auto" size={44} />
                <p className="mt-3 font-display text-3xl font-bold">Ready! Collect at the counter</p>
                <p className="mt-2 inline-flex items-center gap-2 rounded-full bg-white/15 px-4 py-1.5">
                  <User size={16} /> Just say your name: <b>{order.customer_name}</b>
                </p>
                {order.payment_status === "paid" ? (
                  <>
                    <button
                      className="btn btn-lg w-full mt-5 bg-white text-brand-dark text-lg font-bold"
                      onClick={() => confirm("Do you have your prints in hand? Your files will be deleted from Xero.") && tap("collected", { status: "completed" })}
                    >
                      <CheckCircle2 size={22} /> COLLECTED
                    </button>
                    <p className="mt-2 text-sm text-white/90">Tap this once you have your prints. It deletes your files.</p>
                  </>
                ) : (
                  <p className="mt-3 text-sm text-white/90">Pay the shop {rupees(order.total)} to finish.</p>
                )}
              </>
            )}
            {done && (
              <>
                <CheckCircle2 className="mx-auto" size={44} />
                <p className="mt-3 font-display text-3xl font-bold">Collected. Thank you!</p>
                <p className="mt-1 text-white/90">Your files are deleted from Xero.</p>
              </>
            )}
            {cancelled && (
              <>
                <XCircle className="mx-auto" size={44} />
                <p className="mt-3 font-display text-3xl font-bold">Order cancelled</p>
                {order.payment_status === "refunded" && <p className="mt-1">Your money has been refunded.</p>}
              </>
            )}
          </section>
        )}

        {/* Progress */}
        {!cancelled && !awaitingOnline && (
          <section className="card p-4">
            <ol className="grid grid-cols-4">
              {STEPS.map((s, i) => {
                const Icon = s.icon;
                const reached = i <= stepIdx;
                const current = i === stepIdx;
                return (
                  <li key={s.key} className="relative flex flex-col items-center text-center">
                    {i > 0 && (
                      <span
                        className={`absolute top-5 right-1/2 w-full h-0.5 -z-0 ${i <= stepIdx ? "bg-brand" : "bg-line"}`}
                      />
                    )}
                    <span
                      className={`relative z-10 grid place-items-center size-10 rounded-full ${
                        reached ? "bg-brand text-white" : "bg-paper text-muted border border-line"
                      } ${current && !done ? "pulse-ring" : ""}`}
                    >
                      {reached && !current ? <Check size={18} /> : <Icon size={18} />}
                    </span>
                    <span className={`mt-1.5 text-xs font-medium ${reached ? "text-ink" : "text-muted"}`}>{s.label}</span>
                  </li>
                );
              })}
            </ol>
          </section>
        )}

        {/* Payment */}
        {!cancelled && !awaitingOnline && (
          <section className="card p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Payment</h2>
              <span className="font-display text-2xl font-bold">{rupees(order.total)}</span>
            </div>
            {order.payment_status === "paid" ? (
              <p className="mt-2 flex items-center gap-2 text-brand-dark font-medium">
                <CheckCircle2 size={18} /> {order.payment_method === "online" ? "Paid online" : "Paid — confirmed by the shop"}
              </p>
            ) : order.payment_method === "counter" ? (
              <p className="mt-2 rounded-lg bg-warn-bg px-3 py-2 text-sm font-medium text-warn">
                Go to the counter and pay {rupees(order.total)} in cash. The shop prints your order once you&apos;ve paid.
              </p>
            ) : order.payment_status === "claimed" ? (
              <p className="mt-2 rounded-lg bg-warn-bg px-3 py-2 text-sm font-medium text-warn flex items-center gap-2">
                <Clock size={16} /> Waiting for the shop to see your {rupees(order.total)} UPI payment. They print once it&apos;s confirmed.
              </p>
            ) : needsPay ? (
              <p className="mt-2 text-sm text-ink-2">
                Pay {rupees(order.total)} to the shop by UPI. The shop prints your order once they see the payment.
              </p>
            ) : null}

            {needsPay && upiLink && (
              <div className="mt-3 space-y-3">
                <a href={upiLink} className="btn-primary btn-lg w-full">
                  Pay {rupees(order.total)} with UPI app
                </a>
                {qr && (
                  <div className="hidden sm:flex items-center gap-4 rounded-xl border border-line p-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={qr} alt="UPI QR" loading="lazy" decoding="async" className="size-32" />
                    <p className="text-sm text-muted">On a computer? Scan this with any UPI app on your phone.</p>
                  </div>
                )}
                <p className="text-xs text-muted text-center">Paying to {shop.upi_id}</p>
                <button
                  className="btn-ghost w-full"
                  onClick={() => tap("claim", { payment_status: "claimed" })}
                >
                  <Check size={16} /> I&apos;ve paid
                </button>
              </div>
            )}
          </section>
        )}

        {payErr && !awaitingOnline && <p className="rounded-xl bg-[#fef2f2] px-4 py-3 text-sm font-medium text-danger">{payErr}</p>}

        {/* Items */}
        <section className="card p-4">
          <h2 className="font-semibold">Your order</h2>
          <ul className="mt-2 divide-y divide-line text-sm">
            {items.map((it) => (
              <li key={it.id} className="py-2 flex justify-between gap-3">
                <span className="min-w-0">
                  <span className="block truncate text-ink">{it.kind === "file" ? it.file_name : it.service_name}</span>
                  <span className="text-muted text-xs">
                    {it.kind === "file"
                      ? `${it.printed_pages} page${(it.printed_pages ?? 0) > 1 ? "s" : ""}${it.page_range ? ` (${it.page_range})` : ""} × ${it.copies} · ${it.color ? "Colour" : "B/W"} · ${
                          it.duplex ? "both sides" : "one side"
                        } · ${it.paper}`
                      : `× ${it.qty}`}
                    {it.detail && ` · ${it.detail}`}
                  </span>
                </span>
                <span className="tabular-nums">{Number(it.amount) === 0 ? "Free" : rupees(it.amount)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 flex items-center gap-2 text-xs text-muted">
            <ShieldCheck size={14} className="text-brand" />
            {order.files_deleted_at
              ? "Your files have been deleted from Xero."
              : "Your files will be deleted automatically after printing."}
          </p>
        </section>

        {/* Shop */}
        <section className="card p-4">
          <h2 className="font-semibold">{shop.name}</h2>
          <p className="mt-1 text-sm text-muted flex gap-1.5">
            <MapPin size={15} className="shrink-0 mt-0.5" /> {shop.address}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {shop.lat != null && shop.lng != null && (
              <a className="btn-ghost" href={directionsUrl(shop.lat, shop.lng)} target="_blank" rel="noreferrer">
                <Navigation size={16} /> Directions
              </a>
            )}
            <a className="btn-ghost" href={`tel:${shop.phone}`}>
              <Phone size={16} /> Call shop
            </a>
          </div>
          {(order.status === "queued" || awaitingOnline) && order.payment_status === "pending" && (
            <button
              className="mt-3 w-full text-sm text-muted underline underline-offset-2"
              onClick={() => confirm("Cancel this order?") && tap("cancel", { status: "cancelled" })}
            >
              Cancel order
            </button>
          )}
        </section>

        <p className="text-center text-xs text-muted">Keep this page open — it updates by itself.</p>
      </div>
    </main>
  );
}

function ordinal(n: number) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/** People ahead as dots, the one being printed marked, then "You". */
function QueueStrip({ ahead, printing }: { ahead: number; printing: number }) {
  const shown = Math.min(ahead, 7);
  return (
    <div className="mt-5 flex items-center justify-center gap-1.5 flex-wrap">
      {ahead > shown && <span className="text-xs text-slate-400 mr-1">+{ahead - shown}</span>}
      {Array.from({ length: shown }).map((_, i) => {
        const isPrinting = i === 0 && printing > 0 && ahead <= shown;
        return (
          <span
            key={i}
            className={`grid place-items-center size-8 rounded-full ${isPrinting ? "bg-brand-2 text-ink" : "bg-white/15 text-white/80"}`}
            title={isPrinting ? "Printing now" : "Waiting"}
          >
            {isPrinting ? <Printer size={15} /> : <User size={15} />}
          </span>
        );
      })}
      <span className="h-0.5 w-3 bg-white/20" />
      <span className="grid place-items-center h-9 px-3 rounded-full bg-brand-2 text-ink text-sm font-bold pulse-ring">You</span>
    </div>
  );
}
