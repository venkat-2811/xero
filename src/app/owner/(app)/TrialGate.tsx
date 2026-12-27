"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarClock, Loader2, Lock, Mail, Phone } from "lucide-react";
import { Sheet } from "@/components/Sheet";
import { COMMISSION_PCT, MONTHLY_PLAN_PRICE, OWNER_HELP, PLAN_BREAK_EVEN, type Plan } from "@/lib/config";
import { fmtDate } from "@/lib/billing-shared";
import { rupees } from "@/lib/pricing";

/** Minutes between reminders: every 30 on day 6 of the free week, every 10 on day 7. */
export const reminderGap = (daysLeft: number) => (daysLeft === 2 ? 30 : daysLeft === 1 ? 10 : 0);

export async function choosePlan(plan: Plan) {
  const res = await fetch("/api/owner/plan", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ plan }),
  }).catch(() => null);
  if (!res) return "No internet connection. Please try again.";
  if (res.ok) return "";
  return ((await res.json().catch(() => ({}))).error as string) || "Couldn't save your plan. Please try again.";
}

function PlanButtons({ onChosen }: { onChosen: (p: Plan) => void }) {
  const [busy, setBusy] = useState<Plan | null>(null);
  const [err, setErr] = useState("");
  return (
    <div>
      <div className="grid sm:grid-cols-2 gap-2">
        {(
          [
            ["commission", `${COMMISSION_PCT}% of each order`, `Pay only when you print. Best under ${rupees(PLAN_BREAK_EVEN)} a month.`],
            ["monthly", `${rupees(MONTHLY_PLAN_PRICE)} per month`, `Fixed price, unlimited orders. Best over ${rupees(PLAN_BREAK_EVEN)} a month.`],
          ] as [Plan, string, string][]
        ).map(([k, title, sub]) => (
          <button
            key={k}
            disabled={!!busy}
            onClick={async () => {
              setBusy(k);
              setErr("");
              const problem = await choosePlan(k);
              setBusy(null);
              if (problem) setErr(problem);
              else onChosen(k);
            }}
            className="rounded-xl border border-line bg-white p-4 text-left transition hover:border-brand hover:bg-mint-2 disabled:opacity-60"
          >
            <span className="flex items-center gap-2 font-semibold text-ink">
              {title} {busy === k && <Loader2 size={15} className="animate-spin" />}
            </span>
            <span className="mt-0.5 block text-xs text-muted">{sub}</span>
          </button>
        ))}
      </div>
      {err && <p className="mt-2 text-sm text-danger">{err}</p>}
    </div>
  );
}

function Help() {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
      <a href={`tel:${OWNER_HELP.phone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1.5 font-medium text-ink">
        <Phone size={15} className="text-brand" /> {OWNER_HELP.phone}
      </a>
      <a href={`mailto:${OWNER_HELP.email}`} className="inline-flex items-center gap-1.5 font-medium text-ink break-all">
        <Mail size={15} className="text-brand" /> {OWNER_HELP.email}
      </a>
    </div>
  );
}

/** Pops up over the dashboard on the last two free days until a plan is chosen. */
export function PlanReminder({ shopId, daysLeft, endsOn, onChosen }: { shopId: string; daysLeft: number; endsOn: string; onChosen: (p: Plan) => void }) {
  const [open, setOpen] = useState(false);
  const last = useRef(0);
  const gap = reminderGap(daysLeft);
  const key = `xero_plan_reminder_${shopId}`;

  useEffect(() => {
    if (!gap) return setOpen(false);
    const check = () => {
      if (document.visibilityState !== "visible") return;
      let at = last.current;
      try {
        at = Math.max(at, Number(localStorage.getItem(key)) || 0); // survives reloads
      } catch {}
      if (Date.now() - at < gap * 60_000) return;
      last.current = Date.now();
      try {
        localStorage.setItem(key, String(last.current));
      } catch {}
      setOpen(true);
    };
    check();
    const t = setInterval(check, 15_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", check);
    };
  }, [gap, key]);

  return (
    <Sheet open={open} onClose={() => setOpen(false)} title={daysLeft === 1 ? "Your free trial ends tonight" : "Your free trial ends tomorrow"}>
      <div className="space-y-4">
        <p className="flex gap-2 text-sm text-ink-2">
          <CalendarClock size={18} className="shrink-0 text-warn" />
          <span>
            Choose a plan to keep taking orders. Without one, Xero stops for your shop on{" "}
            <b>{fmtDate(endsOn, { weekday: "long", day: "numeric", month: "long" })}</b>. You pay nothing for orders before that day.
          </span>
        </p>
        <PlanButtons
          onChosen={(p) => {
            setOpen(false);
            onChosen(p);
          }}
        />
        <p className="text-sm text-muted">Questions? Call or email us.</p>
        <Help />
        <button className="btn-ghost w-full" onClick={() => setOpen(false)}>
          Remind me in {gap} minutes
        </button>
      </div>
    </Sheet>
  );
}

/** Free week over and no plan chosen: this takes the place of the dashboard. */
export function TrialLocked({ waiting, onChosen }: { waiting: number; onChosen: (p: Plan) => void }) {
  return (
    <div className="mx-auto max-w-xl px-4 py-10">
      <div className="card p-6 space-y-5">
        <div>
          <span className="grid place-items-center size-12 rounded-2xl bg-ink text-white">
            <Lock size={22} />
          </span>
          <h1 className="mt-4 text-2xl font-bold">Your free trial has ended</h1>
          <p className="mt-1 text-ink-2">
            New orders are off for your shop. Choose a plan and it starts working again straight away. Your prices and QR code are saved.
          </p>
        </div>
        <PlanButtons onChosen={onChosen} />
        <div className="rounded-xl bg-paper border border-line p-4 space-y-2">
          <p className="font-semibold">Need help? Contact us</p>
          <Help />
        </div>
        {waiting > 0 && (
          <a href="/owner" className="btn-ghost w-full">
            Finish {waiting} order{waiting === 1 ? "" : "s"} already waiting
          </a>
        )}
      </div>
    </div>
  );
}
