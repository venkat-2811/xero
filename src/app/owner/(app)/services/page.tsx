"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Check, Loader2, PartyPopper, Plus, Trash2 } from "lucide-react";
import { shopChanged } from "@/lib/owner-changed";
import { supabaseBrowser } from "@/lib/supabase/browser";
import type { Service } from "@/lib/types";
import { useShop } from "../OwnerContext";

const CATS: { key: Service["category"]; label: string }[] = [
  { key: "print", label: "Printing (per side)" },
  { key: "lamination", label: "Lamination" },
  { key: "binding", label: "Binding & finishing" },
  { key: "photo", label: "Photos" },
  { key: "scan", label: "Scanning & photocopy" },
  { key: "other", label: "Other services" },
];
const UNITS: Service["unit"][] = ["item", "page", "copy"];

/** "2.5" → 2.5. Empty or wrong → null, so a price is never set to free by accident. */
function toPrice(v: string) {
  const n = parseFloat(v);
  return v.trim() === "" || !(n >= 0) || n > 100000 ? null : Math.round(n * 100) / 100;
}

export default function ServicesPage() {
  const shop = useShop();
  const [list, setList] = useState<Service[] | null>(null);
  const [welcome, setWelcome] = useState(false);
  const [err, setErr] = useState("");
  const [savedId, setSavedId] = useState<string | null>(null);
  const [draft, setDraft] = useState({ name: "", category: "other" as Service["category"], unit: "item" as Service["unit"], price: "" });
  const [adding, setAdding] = useState(false);
  const [pricing, setPricing] = useState<string | null>(null); // the suggestion waiting for its price

  const load = useCallback(async () => {
    const { data } = await supabaseBrowser().from("services").select("*").eq("shop_id", shop.id).order("sort").order("name");
    setList(((data ?? []) as Service[]).map((s) => ({ ...s, price: Number(s.price) })));
  }, [shop.id]);

  useEffect(() => {
    load();
    setWelcome(new URLSearchParams(location.search).has("welcome"));
  }, [load]);

  const patch = async (id: string, p: Partial<Service>) => {
    const before = list!.find((s) => s.id === id)!;
    setList((xs) => xs!.map((s) => (s.id === id ? { ...s, ...p } : s)));
    const { error } = await supabaseBrowser().from("services").update(p).eq("id", id);
    if (error) {
      // put back only what this change touched
      const old = Object.fromEntries(Object.keys(p).map((k) => [k, before[k as keyof Service]]));
      setList((xs) => xs!.map((s) => (s.id === id ? { ...s, ...old } : s)));
      setErr(`Couldn't save “${before.name}”. Check your internet and try again.`);
    } else {
      shopChanged();
      setErr("");
      setSavedId(id);
      setTimeout(() => setSavedId((x) => (x === id ? null : x)), 1200);
    }
  };

  const remove = async (s: Service) => {
    if (!confirm(`Delete “${s.name}”?`)) return;
    setList((xs) => xs!.filter((x) => x.id !== s.id));
    const { error } = await supabaseBrowser().from("services").delete().eq("id", s.id);
    if (error) {
      setErr(`Couldn't delete “${s.name}”. Please try again.`);
      load();
    } else shopChanged();
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-6">
      {welcome && (
        <div className="mb-5 rounded-2xl bg-mint border border-brand/20 p-4 flex gap-3">
          <PartyPopper className="text-brand-dark shrink-0" />
          <div className="text-sm">
            <p className="font-semibold text-ink">Your shop is created!</p>
            <p className="text-ink-2">
              Set your prices below, then{" "}
              <Link href="/owner/qr" className="font-semibold text-brand-dark underline">
                print your QR poster
              </Link>{" "}
              for the counter.
            </p>
          </div>
        </div>
      )}
      <h1 className="text-2xl font-bold">Services & prices</h1>
      <p className="text-muted text-sm">You decide every price. Customers see a service only after you add its price. Changes are live instantly.</p>

      {err && (
        <p role="alert" className="mt-3 rounded-xl bg-[#fef2f2] px-4 py-3 text-sm font-medium text-danger">
          {err}
        </p>
      )}

      {!list ? (
        <Loader2 className="mt-8 animate-spin text-brand" />
      ) : (
        <div className="mt-5 space-y-4">
          {!list.some((s) => s.category === "print" && s.is_active) && (
            <PrintPrices
              services={list}
              onSave={async (rows) => {
                await Promise.all(rows.map((r) => patch(r.id, { price: r.price, is_active: true })));
              }}
            />
          )}
          {CATS.map((c) => {
            const all = list.filter((s) => s.category === c.key);
            const items = all.filter((s) => s.is_active);
            const off = all.filter((s) => !s.is_active);
            if (!all.length) return null;
            return (
              <section key={c.key} className="card overflow-hidden">
                <h2 className="px-4 pt-4 pb-2 text-xs font-semibold tracking-wide text-muted uppercase">{c.label}</h2>
                <ul className="divide-y divide-line">
                  {items.map((s) => (
                    <li key={s.id} className="flex items-center gap-3 px-4 py-3">
                      <button
                        onClick={() => patch(s.id, { is_active: false })}
                        className="relative h-6 w-10 shrink-0 rounded-full bg-brand"
                        aria-label={`Stop offering ${s.name}`}
                      >
                        <span className="absolute top-0.5 left-[18px] size-5 rounded-full bg-white shadow" />
                      </button>
                      {s.key ? (
                        <span className="flex-1 min-w-0 text-[15px] truncate">{s.name}</span>
                      ) : (
                        <input
                          className="flex-1 min-w-0 bg-transparent text-[15px] outline-none rounded-md focus:ring-4 focus:ring-mint"
                          aria-label="Service name"
                          maxLength={80}
                          key={s.name}
                          defaultValue={s.name}
                          onBlur={(e) => {
                            const v = e.target.value.trim();
                            if (v.length < 2) e.target.value = s.name;
                            else if (v !== s.name) patch(s.id, { name: v });
                          }}
                        />
                      )}
                      {s.price === 0 && <span className="pill bg-mint text-brand-dark">Free</span>}
                      {savedId === s.id && <Check size={16} className="text-brand" />}
                      <label className="flex items-center rounded-lg border border-line h-10 w-28 focus-within:border-brand focus-within:ring-4 focus-within:ring-mint">
                        <span className="pl-3 text-muted">₹</span>
                        <input
                          className="w-full px-1.5 outline-none bg-transparent tabular-nums"
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="0.5"
                          key={s.price}
                          defaultValue={s.price}
                          onBlur={(e) => {
                            const v = toPrice(e.target.value);
                            // an emptied box goes back to the old price instead of becoming free; prints are never free
                            if (v === null || (v === 0 && s.category === "print")) e.target.value = String(s.price);
                            else if (v !== s.price) patch(s.id, { price: v });
                          }}
                        />
                        <span className="pr-2 text-xs text-muted whitespace-nowrap">/{s.unit}</span>
                      </label>
                      {!s.key && (
                        <button
                          className="text-muted hover:text-danger"
                          aria-label="Delete"
                          onClick={() => remove(s)}
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
                {off.length > 0 && (
                  <div className="border-t border-line bg-paper/60 px-4 py-3">
                    <p className="text-xs text-muted mb-2">{items.length ? "Do you also offer these?" : "Do you offer these?"} Tap one and type your price.</p>
                    <div className="flex flex-wrap gap-1.5">
                      {off.map((s) =>
                        pricing === s.id ? (
                          <AskPrice
                            key={s.id}
                            service={s}
                            onCancel={() => setPricing(null)}
                            onAdd={(price) => {
                              setPricing(null);
                              patch(s.id, { price, is_active: true });
                            }}
                          />
                        ) : (
                          <button key={s.id} className="chip h-auto min-h-9 py-1.5 text-left" onClick={() => setPricing(s.id)}>
                            <Plus size={14} className="mr-1 text-brand shrink-0" /> {s.name}
                          </button>
                        )
                      )}
                    </div>
                  </div>
                )}
              </section>
            );
          })}

          <form
            className="card p-4"
            onSubmit={async (e) => {
              e.preventDefault();
              const price = parseFloat(draft.price);
              if (!draft.name.trim() || !(price >= 0)) return;
              setAdding(true);
              await supabaseBrowser()
                .from("services")
                .insert({ shop_id: shop.id, name: draft.name.trim(), category: draft.category, unit: draft.unit, price, sort: 200 });
              setDraft({ name: "", category: "other", unit: "item", price: "" });
              setAdding(false);
              shopChanged();
              load();
            }}
          >
            <h2 className="font-semibold">Add your own service</h2>
            <p className="text-sm text-muted">e.g. Railway ticket booking, Rental agreement, Ration card lamination</p>
            <div className="mt-3 grid sm:grid-cols-[1fr_140px_110px_110px] gap-2">
              <input className="input" placeholder="Service name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              <select className="input" value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value as Service["category"] })}>
                {CATS.filter((c) => c.key !== "print").map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.label}
                  </option>
                ))}
              </select>
              <select className="input" value={draft.unit} onChange={(e) => setDraft({ ...draft, unit: e.target.value as Service["unit"] })}>
                {UNITS.map((u) => (
                  <option key={u} value={u}>
                    per {u}
                  </option>
                ))}
              </select>
              <input className="input" placeholder="₹ price" type="number" inputMode="decimal" min={0} step="0.5" value={draft.price} onChange={(e) => setDraft({ ...draft, price: e.target.value })} />
            </div>
            <button className="btn-dark mt-3" disabled={adding || !draft.name.trim() || draft.price === ""}>
              {adding ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />} Add service
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

/** First thing a new shop fills in: what one side of A4 costs. */
function PrintPrices({ services, onSave }: { services: Service[]; onSave: (rows: { id: string; price: number }[]) => Promise<void> }) {
  const [v, setV] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const rows = [
    { key: "print_bw", label: "B/W, one side" },
    { key: "print_bw_duplex", label: "B/W, both sides (per side)" },
    { key: "print_color", label: "Colour, one side" },
    { key: "print_color_duplex", label: "Colour, both sides (per side)" },
  ].flatMap((r) => {
    const svc = services.find((s) => s.key === r.key);
    return svc ? [{ ...r, id: svc.id, price: toPrice(v[r.key] ?? "") }] : [];
  });
  const filled = rows.filter((r) => r.price !== null && r.price > 0) as { id: string; price: number }[];
  const canPrint = rows.some((r) => (r.key === "print_bw" || r.key === "print_color") && (r.price ?? 0) > 0);
  return (
    <form
      className="card border-brand p-5 ring-4 ring-mint"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        await onSave(filled);
        setBusy(false);
      }}
    >
      <h2 className="text-lg font-semibold">Start here: your A4 print prices</h2>
      <p className="text-sm text-muted">Customers can order once you add at least one. Leave empty what you don&apos;t offer.</p>
      <div className="mt-4 grid sm:grid-cols-2 gap-3">
        {rows.map((r) => (
          <label key={r.key} className="block">
            <span className="label">{r.label}</span>
            <span className="relative block">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-muted">₹</span>
              <input
                className="input pl-8 tabular-nums"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.5"
                value={v[r.key] ?? ""}
                onChange={(e) => setV({ ...v, [r.key]: e.target.value })}
              />
            </span>
          </label>
        ))}
      </div>
      <button className="btn-primary mt-4 w-full sm:w-auto" disabled={!canPrint || busy}>
        {busy && <Loader2 size={16} className="animate-spin" />} Save print prices
      </button>
    </form>
  );
}

function AskPrice({ service, onAdd, onCancel }: { service: Service; onAdd: (price: number) => void; onCancel: () => void }) {
  const [v, setV] = useState(service.price > 0 ? String(service.price) : "");
  const price = toPrice(v);
  // nothing in the print list should be free; stapling or punching can be
  const ok = price !== null && (service.category !== "print" || price > 0);
  return (
    <form
      className="w-full rounded-xl border border-brand bg-white p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) onAdd(price);
      }}
    >
      <p className="text-sm font-medium">{service.name}</p>
      <div className="mt-2 flex items-center gap-2">
        <label className="relative flex-1 min-w-0">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted">₹</span>
          <input
            className="input h-10 pl-7 tabular-nums"
            aria-label={`Price per ${service.unit}`}
            type="number"
            inputMode="decimal"
            min={0}
            step="0.5"
            autoFocus
            placeholder={`per ${service.unit}`}
            value={v}
            onChange={(e) => setV(e.target.value)}
          />
        </label>
        <button className="btn-primary h-10 text-sm" disabled={!ok}>
          Add
        </button>
        <button type="button" className="btn-ghost h-10 text-sm" onClick={onCancel}>
          Cancel
        </button>
      </div>
      {service.category !== "print" && <p className="mt-1.5 text-xs text-muted">Type 0 if you do it free.</p>}
    </form>
  );
}
