"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Check, Loader2, PartyPopper, Plus, Trash2 } from "lucide-react";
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

export default function ServicesPage() {
  const shop = useShop();
  const [list, setList] = useState<Service[] | null>(null);
  const [welcome, setWelcome] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [draft, setDraft] = useState({ name: "", category: "other" as Service["category"], unit: "item" as Service["unit"], price: "" });
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabaseBrowser().from("services").select("*").eq("shop_id", shop.id).order("sort").order("name");
    setList(((data ?? []) as Service[]).map((s) => ({ ...s, price: Number(s.price) })));
  }, [shop.id]);

  useEffect(() => {
    load();
    setWelcome(new URLSearchParams(location.search).has("welcome"));
  }, [load]);

  const patch = async (id: string, p: Partial<Service>) => {
    setList((xs) => xs!.map((s) => (s.id === id ? { ...s, ...p } : s)));
    const { error } = await supabaseBrowser().from("services").update(p).eq("id", id);
    if (!error) {
      setSavedId(id);
      setTimeout(() => setSavedId((x) => (x === id ? null : x)), 1200);
    }
  };

  const remove = async (s: Service) => {
    if (!confirm(`Delete “${s.name}”?`)) return;
    await supabaseBrowser().from("services").delete().eq("id", s.id);
    load();
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-6">
      {welcome && (
        <div className="mb-5 rounded-2xl bg-mint border border-brand/20 p-4 flex gap-3">
          <PartyPopper className="text-brand-dark shrink-0" />
          <div className="text-sm">
            <p className="font-semibold text-ink">Your shop is live!</p>
            <p className="text-ink-2">
              Check the prices below, then{" "}
              <Link href="/owner/qr" className="font-semibold text-brand-dark underline">
                print your QR poster
              </Link>{" "}
              for the counter.
            </p>
          </div>
        </div>
      )}
      <h1 className="text-2xl font-bold">Services & prices</h1>
      <p className="text-muted text-sm">Set your own prices. Tap a suggestion to start offering it. Changes are live instantly.</p>

      {!list ? (
        <Loader2 className="mt-8 animate-spin text-brand" />
      ) : (
        <div className="mt-5 space-y-4">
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
                      <span className="flex-1 min-w-0 text-[15px] truncate">{s.name}</span>
                      {savedId === s.id && <Check size={16} className="text-brand" />}
                      <label className="flex items-center rounded-lg border border-line h-10 w-28 focus-within:border-brand focus-within:ring-4 focus-within:ring-mint">
                        <span className="pl-3 text-muted">₹</span>
                        <input
                          className="w-full px-1.5 outline-none bg-transparent tabular-nums"
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="0.5"
                          defaultValue={s.price}
                          onBlur={(e) => {
                            const v = Math.max(0, Math.round(parseFloat(e.target.value || "0") * 100) / 100);
                            if (v !== s.price) patch(s.id, { price: v });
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
                    <p className="text-xs text-muted mb-2">Do you also offer these? Tap to add, then set your price.</p>
                    <div className="flex flex-wrap gap-1.5">
                      {off.map((s) => (
                        <button key={s.id} className="chip h-auto min-h-9 py-1.5 text-left" onClick={() => patch(s.id, { is_active: true })}>
                          <Plus size={14} className="mr-1 text-brand shrink-0" /> {s.name}
                        </button>
                      ))}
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
