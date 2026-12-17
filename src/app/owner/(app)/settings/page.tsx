"use client";

import { useEffect, useState } from "react";
import { BadgeIndianRupee, CheckCircle2, Clock } from "lucide-react";
import { COMMISSION_PCT } from "@/lib/config";
import { useOwner, useShop } from "../OwnerContext";
import { ShopForm } from "../ShopForm";

export default function SettingsPage() {
  const { user, setShop } = useOwner();
  const shop = useShop();
  const [status, setStatus] = useState<{ online: boolean; mode: "route" | "payouts" } | null>(null);
  useEffect(() => {
    fetch("/api/owner/payment-status").then((r) => r.json()).then(setStatus).catch(() => {});
  }, [shop.upi_id]);
  const linked = !!status?.online;
  return (
    <div className="mx-auto max-w-2xl px-4 py-6">
      <h1 className="text-2xl font-bold">Shop profile</h1>
      <p className="text-muted text-sm">This is what customers see.</p>

      <section className={`mt-5 rounded-2xl border p-4 flex gap-3 ${linked ? "bg-mint-2 border-brand/20" : "bg-white border-line"}`}>
        <BadgeIndianRupee className={linked ? "text-brand-dark" : "text-muted"} />
        <div className="text-sm">
          <p className="font-semibold text-ink flex items-center gap-1.5">
            Online payments{" "}
            {linked ? (
              <span className="pill bg-mint text-brand-dark">
                <CheckCircle2 size={12} /> Active
              </span>
            ) : (
              <span className="pill bg-slate-100 text-muted">
                <Clock size={12} /> Not set up
              </span>
            )}
          </p>
          <p className="mt-1 text-ink-2">
            {linked
              ? status?.mode === "payouts"
                ? `Customers pay online. When you press “Handed over”, ${100 - COMMISSION_PCT}% is sent to your UPI ID (${shop.upi_id}) instantly; Xero keeps ${COMMISSION_PCT}%.`
                : `Customers pay online. ${100 - COMMISSION_PCT}% of every payment goes straight to your bank account; Xero keeps ${COMMISSION_PCT}%.`
              : `Online payments are coming soon. Until then customers inside your shop pay cash at the counter, and Xero's ${COMMISSION_PCT}% fee is shown in Earnings to settle monthly.`}
          </p>
        </div>
      </section>

      <div className="mt-5">
        <ShopForm initial={shop} userId={user.id} submitLabel="Save changes" onSaved={setShop} />
      </div>
    </div>
  );
}
