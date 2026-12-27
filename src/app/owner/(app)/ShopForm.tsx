"use client";

import { useState } from "react";
import { CheckCircle2, Loader2, LocateFixed } from "lucide-react";
import { shopChanged } from "@/lib/owner-changed";
import { cleanPhone } from "@/lib/phone";
import { supabaseBrowser } from "@/lib/supabase/browser";
import type { Shop } from "@/lib/types";
import { COMMISSION_PCT, FREE_DAYS, MONTHLY_PLAN_PRICE, PLAN_BREAK_EVEN, type Plan } from "@/lib/config";
import { rupees } from "@/lib/pricing";

type Form = {
  name: string;
  owner_name: string;
  phone: string;
  address: string;
  area: string;
  city: string;
  hours: string;
  upi_id: string;
  lat: number | null;
  lng: number | null;
  accepts_remote: boolean;
  accepts_counter: boolean;
};

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36) || "shop";

export function ShopForm({
  initial,
  userId,
  onSaved,
  submitLabel,
}: {
  initial: Shop | null;
  userId: string;
  onSaved: (s: Shop) => void;
  submitLabel: string;
}) {
  const [f, setF] = useState<Form>({
    name: initial?.name ?? "",
    owner_name: initial?.owner_name ?? "",
    phone: initial?.phone ?? "",
    address: initial?.address ?? "",
    area: initial?.area ?? "",
    city: initial?.city ?? "Hyderabad",
    hours: initial?.hours ?? "9 AM – 9 PM",
    upi_id: initial?.upi_id ?? "",
    lat: initial?.lat ?? null,
    lng: initial?.lng ?? null,
    accepts_remote: initial?.accepts_remote ?? true,
    accepts_counter: initial?.accepts_counter ?? true,
  });
  const [plan, setPlan] = useState<Plan | "later">("later");
  const [locating, setLocating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [phoneErr, setPhoneErr] = useState("");
  const [saved, setSaved] = useState(false);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setF((x) => ({ ...x, [k]: v }));
    setSaved(false);
  };

  const locate = () => {
    if (!navigator.geolocation) return setErr("This device can't share location.");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        set("lat", +p.coords.latitude.toFixed(6));
        set("lng", +p.coords.longitude.toFixed(6));
        setLocating(false);
      },
      () => {
        setErr("Location permission denied. Allow location to show your shop on the nearby list.");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  };

  const current = f;
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErr("");
    setPhoneErr("");
    // Take what is really in the boxes: some phones autofill them without telling the page
    const typed = Object.fromEntries([...new FormData(e.currentTarget)].map(([k, v]) => [k, String(v)])) as Partial<Form>;
    const f: Form = { ...current, ...typed };
    setF(f);
    const phone = cleanPhone(f.phone);
    if (!phone) {
      const n = f.phone.replace(/\D/g, "").length;
      setPhoneErr(f.phone.trim() ? `Enter a 10-digit mobile number${n ? ` (this has ${n} digits)` : ""}.` : "Enter the shop's mobile number.");
      e.currentTarget.querySelector<HTMLInputElement>("[name=phone]")?.focus();
      return;
    }
    const upi = f.upi_id.trim();
    if (upi && !/^[\w.\-]{2,256}@[a-zA-Z][a-zA-Z0-9.\-]{1,64}$/.test(upi)) return setErr("That UPI ID doesn't look right (example: 98xxxxxx@ybl).");
    if (!f.accepts_counter && !upi) return setErr("Turn on cash at the shop, or add your UPI ID so customers can pay you.");
    setBusy(true);
    const sb = supabaseBrowser();
    const payload = {
      name: f.name.trim(),
      owner_name: f.owner_name.trim(),
      phone,
      address: f.address.trim(),
      area: f.area.trim() || null,
      city: f.city.trim() || "Hyderabad",
      hours: f.hours.trim() || null,
      upi_id: upi || null,
      lat: f.lat,
      lng: f.lng,
      accepts_remote: f.accepts_remote,
      accepts_counter: f.accepts_counter,
    };
    let res;
    if (initial) {
      res = await sb.from("shops").update(payload).eq("id", initial.id).select("*").single();
    } else {
      const base = slugify(`${f.name} ${f.area}`);
      res = await sb
        .from("shops")
        .insert({
          ...payload,
          owner_id: userId,
          initial_plan: plan,
          slug: `${base}-${Math.random().toString(36).slice(2, 6)}`,
        })
        .select("*")
        .single();
    }
    setBusy(false);
    if (res.error) return setErr("Couldn't save. " + res.error.message);
    setSaved(true);
    shopChanged();
    onSaved(res.data as Shop);
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="card p-5 space-y-3">
        <h2 className="font-semibold">Shop details</h2>
        <Field label="Shop name" name="name" value={f.name} onChange={(v) => set("name", v)} placeholder="Sai Xerox & Online Services" required />
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Owner name" name="owner_name" value={f.owner_name} onChange={(v) => set("owner_name", v)} required />
          <Field label="Shop phone" name="phone" value={f.phone} onChange={(v) => {
              set("phone", v);
              setPhoneErr("");
            }} type="tel" autoComplete="tel" placeholder="98xxxxxxxx" error={phoneErr} required />
        </div>
        <Field label="Address" name="address" value={f.address} onChange={(v) => set("address", v)} placeholder="Shop no, street, landmark" required />
        <div className="grid sm:grid-cols-3 gap-3">
          <Field label="Area" name="area" value={f.area} onChange={(v) => set("area", v)} placeholder="Vanasthalipuram" required />
          <Field label="City" name="city" value={f.city} onChange={(v) => set("city", v)} required />
          <Field label="Timings" name="hours" value={f.hours} onChange={(v) => set("hours", v)} />
        </div>
        <div className="rounded-xl border border-line p-3 flex items-center gap-3">
          <div className="flex-1 text-sm">
            <p className="font-medium">Shop location</p>
            <p className="text-muted">
              {f.lat != null ? `Saved (${f.lat.toFixed(4)}, ${f.lng?.toFixed(4)})` : "Tap while you're at the shop so nearby customers can find you."}
            </p>
          </div>
          <button type="button" className={f.lat != null ? "btn-ghost" : "btn-dark"} onClick={locate} disabled={locating}>
            {locating ? <Loader2 size={16} className="animate-spin" /> : <LocateFixed size={16} />}
            {f.lat != null ? "Update" : "Use my location"}
          </button>
        </div>
      </div>

      <div className="card p-5 space-y-3">
        <h2 className="font-semibold">Getting paid</h2>
        <Field
          label="Your UPI ID (customers pay you directly)"
          name="upi_id" value={f.upi_id}
          onChange={(v) => set("upi_id", v)}
          placeholder="98xxxxxxxx@ybl"
          autoCapitalize="off"
        />
        <Toggle on={f.accepts_counter} onChange={(v) => set("accepts_counter", v)} title="Accept cash at the shop" sub="Only for customers inside the shop. You print after they pay." />
        <Toggle on={f.accepts_remote} onChange={(v) => set("accepts_remote", v)} title="Accept orders from home" sub="Customers send prints from home and pay you by UPI first. Needs your UPI ID." />
      </div>

      {!initial && (
        <div className="card p-5 space-y-3">
          <h2 className="font-semibold">Choose your Xero plan</h2>
          <p className="text-sm text-muted -mt-1">
            <b className="text-brand-dark">Your first {FREE_DAYS} days are free.</b> Pick a plan now, or decide once you&apos;ve tried it.
          </p>
          <div className="grid sm:grid-cols-2 gap-2">
            {(
              [
                ["commission", `${COMMISSION_PCT}% of each order`, `Pay only when you print · billed weekly · best under ${rupees(PLAN_BREAK_EVEN)}/month`],
                ["monthly", `${rupees(MONTHLY_PLAN_PRICE)} per month`, `Fixed price, unlimited orders · best over ${rupees(PLAN_BREAK_EVEN)}/month`],
              ] as [Plan, string, string][]
            ).map(([k, t, d]) => (
              <button
                type="button"
                key={k}
                onClick={() => setPlan(k)}
                className={`rounded-xl border p-3 text-left transition ${plan === k ? "border-brand bg-mint-2 ring-4 ring-mint" : "border-line bg-white"}`}
              >
                <span className="block font-semibold">{t}</span>
                <span className="block text-xs text-muted mt-0.5">{d}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPlan("later")}
              className={`sm:col-span-2 rounded-xl border p-3 text-left transition ${plan === "later" ? "border-brand bg-mint-2 ring-4 ring-mint" : "border-line bg-white"}`}
            >
              <span className="block font-semibold">I will choose after trial</span>
              <span className="block text-xs text-muted mt-0.5">
                Use everything free for {FREE_DAYS} days. We&apos;ll remind you on the last two days. Without a plan, new orders stop after that.
              </span>
            </button>
          </div>
        </div>
      )}

      {err && <p className="text-sm text-danger">{err}</p>}
      <button className="btn-primary btn-lg w-full sm:w-auto" disabled={busy}>
        {busy ? <Loader2 size={18} className="animate-spin" /> : saved ? <CheckCircle2 size={18} /> : null}
        {saved && initial ? "Saved" : submitLabel}
      </button>
    </form>
  );
}

function Field({
  label,
  value,
  onChange,
  error,
  ...rest
}: { label: string; error?: string; value: string; onChange: (v: string) => void } & Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "onChange" | "value"
>) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <input className="input" value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={!!error} {...rest} />
      {error && <span className="mt-1 block text-sm text-danger">{error}</span>}
    </label>
  );
}

export function Toggle({ on, onChange, title, sub }: { on: boolean; onChange: (v: boolean) => void; title: string; sub?: string }) {
  return (
    <button type="button" onClick={() => onChange(!on)} className="w-full flex items-center gap-3 text-left">
      <span className="flex-1">
        <span className="block text-[15px] font-medium">{title}</span>
        {sub && <span className="block text-sm text-muted">{sub}</span>}
      </span>
      <span className={`relative h-7 w-12 rounded-full transition ${on ? "bg-brand" : "bg-slate-300"}`}>
        <span className={`absolute top-0.5 size-6 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
      </span>
    </button>
  );
}
