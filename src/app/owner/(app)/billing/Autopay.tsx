"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Loader2, Repeat } from "lucide-react";
import { MONTHLY_PLAN_PRICE } from "@/lib/config";
import { fmtDate, istDate } from "@/lib/billing-shared";
import { rupees } from "@/lib/pricing";
import { approveAutopay } from "@/lib/razorpay-client";
import { supabaseBrowser } from "@/lib/supabase/browser";

type Sub = { id: string; status: string; starts_on: string; next_charge: string | null; ending: boolean };
const long = (ymd: string) => fmtDate(ymd, { day: "numeric", month: "long", year: "numeric" });

/** Monthly plan only: pay ₹1,999 automatically instead of a bill on the 1st. */
export function Autopay({ shopId, onChanged }: { shopId: string; onChanged: () => void }) {
  const [sub, setSub] = useState<Sub | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const read = useCallback(async () => {
    const { data } = await supabaseBrowser()
      .from("subscriptions")
      .select("id,status,starts_on,next_charge,ending")
      .eq("shop_id", shopId)
      .in("status", ["authenticated", "active", "pending"])
      .order("created_at", { ascending: false })
      .limit(1);
    setSub((data?.[0] as Sub) ?? null);
  }, [shopId]);
  const refresh = useCallback(async () => {
    await fetch("/api/owner/autopay", { method: "PUT" }).catch(() => {});
    await read();
  }, [read]);
  useEffect(() => {
    void read().then(refresh);
  }, [read, refresh]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr("");
    try {
      await fn();
    } catch (e) {
      setErr((e as Error).message || "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };
  const setUp = () =>
    run(async () => {
      const res = await fetch("/api/owner/autopay", { method: "POST" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || "Couldn't open autopay. Please try again.");
      if (!(await approveAutopay(j))) return; // closed the window
      // Razorpay needs a moment to confirm
      for (let i = 0; i < 4; i++) {
        await refresh();
        await new Promise((r) => setTimeout(r, 1500));
      }
      onChanged();
    });
  const turnOff = () =>
    run(async () => {
      if (!confirm("Turn off autopay? You'll get a bill on the 1st of each month instead.")) return;
      const res = await fetch("/api/owner/autopay", { method: "DELETE" });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Couldn't turn it off.");
      await read();
      onChanged();
    });

  if (sub === undefined) return null;
  const next = sub?.next_charge ? istDate(new Date(sub.next_charge)) : sub?.starts_on;
  return (
    <section className={`card p-5 flex flex-wrap items-center gap-4 ${sub && !sub.ending ? "border-brand/30 bg-mint-2" : ""}`}>
      {sub && !sub.ending ? <CheckCircle2 className="text-brand-dark" /> : <Repeat className="text-brand" />}
      <div className="flex-1 min-w-[220px]">
        <p className="font-semibold">
          {!sub ? "Pay automatically every month" : sub.ending ? "Autopay is turned off" : sub.status === "pending" ? "Autopay payment didn't go through" : "Autopay is on"}
        </p>
        <p className="text-sm text-ink-2">
          {!sub
            ? `Approve once with UPI or card and ${rupees(MONTHLY_PLAN_PRICE)} is paid each month. No bills to remember. Turn it off any time.`
            : sub.ending
              ? "The month you've paid for keeps running until it ends."
              : sub.status === "pending"
                ? "Razorpay will try again. Please keep enough balance in your account."
                : next
                  ? `Next ${rupees(MONTHLY_PLAN_PRICE)} on ${long(next)}.`
                  : ""}
        </p>
        {err && <p className="mt-1 text-sm text-danger">{err}</p>}
      </div>
      {!sub || sub.ending ? (
        <button className="btn-primary" disabled={busy} onClick={setUp}>
          {busy && <Loader2 size={16} className="animate-spin" />} {sub ? "Turn on again" : "Set up autopay"}
        </button>
      ) : (
        <button className="text-sm text-muted underline underline-offset-2 disabled:opacity-50" disabled={busy} onClick={turnOff}>
          {busy ? "Turning off…" : "Turn off"}
        </button>
      )}
    </section>
  );
}
