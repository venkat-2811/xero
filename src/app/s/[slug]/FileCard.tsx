"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, FileText, IdCard, Palette, Trash2, Type } from "lucide-react";
import { Stepper } from "@/components/Sheet";
import { findPrintService, rupees } from "@/lib/pricing";
import type { Paper, PrintSettings, Service } from "@/lib/types";
import { price, shortName, type PricedFile } from "./cart";

export type PickMode = "pages" | "colour";

export function FileCard({
  item,
  index,
  count,
  services,
  finishing,
  onChange,
  onMove,
  onRemove,
  onPick,
  onApplyAll,
}: {
  item: PricedFile;
  index: number;
  count: number;
  services: Service[];
  finishing: Service[];
  onChange: (patch: Partial<PrintSettings>) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
  onPick: (mode: PickMode) => void;
  onApplyAll: () => void;
}) {
  const { file: f, chosen, parts } = item;
  const s = f.settings;
  const offers = (color: boolean, paper: Paper) => !!findPrintService(services, { color, duplex: false, paper });
  const papers = (["A4", "A3", "Legal"] as Paper[]).filter((p) => offers(false, p) || offers(true, p));
  const mixed = !!s.colorRange;
  const canMix = f.pages > 1 && s.perSide === 1 && offers(false, s.paper) && offers(true, s.paper);
  const [more, setMore] = useState(false);

  const extras = [
    s.paper !== "A4" && s.paper,
    s.perSide > 1 && `${s.perSide} pages per side`,
    ...item.finish.map((x) => shortName(x.svc)),
  ].filter(Boolean) as string[];

  return (
    <section className="card p-4 animate-pop">
      <div className="flex items-start gap-3">
        <div className="relative size-12 shrink-0">
          <div className="size-12 rounded-xl bg-paper border border-line overflow-hidden grid place-items-center text-ink-2">
            {f.preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={f.preview} alt="" loading="lazy" decoding="async" className="size-full object-cover object-top" />
            ) : f.kind === "text" ? (
              <Type size={20} />
            ) : f.kind === "idcard" ? (
              <IdCard size={20} />
            ) : (
              <FileText size={20} />
            )}
          </div>
          {count > 1 && (
            <span className="absolute -left-2 -top-2 grid place-items-center size-6 rounded-full bg-ink text-white text-xs font-bold">{index + 1}</span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-medium truncate">{f.name}</p>
          <p className="text-sm text-muted">
            {f.pages} page{f.pages > 1 ? "s" : ""}
          </p>
        </div>
        <p className="font-semibold pt-0.5">{rupees(item.amount)}</p>
        <div className="flex -mr-2 -mt-1">
          {count > 1 && (
            <>
              <IconBtn label={`Print ${f.name} earlier`} disabled={index === 0} onClick={() => onMove(-1)}>
                <ArrowUp size={17} />
              </IconBtn>
              <IconBtn label={`Print ${f.name} later`} disabled={index === count - 1} onClick={() => onMove(1)}>
                <ArrowDown size={17} />
              </IconBtn>
            </>
          )}
          <IconBtn label={`Remove ${f.name}`} onClick={onRemove} danger>
            <Trash2 size={17} />
          </IconBtn>
        </div>
      </div>

      <div className="mt-3 grid gap-2">
        <Seg
          options={[
            { v: "bw", l: "B/W", disabled: !offers(false, s.paper) },
            { v: "colour", l: "Colour", disabled: !offers(true, s.paper) },
            ...(f.pages > 1 ? [{ v: "some", l: "Some in colour", disabled: !canMix }] : []),
          ]}
          value={mixed ? "some" : s.color ? "colour" : "bw"}
          onChange={(v) => (v === "some" ? onPick("colour") : onChange({ color: v === "colour", colorRange: "" }))}
        />
        {mixed && (
          <button
            type="button"
            onClick={() => onPick("colour")}
            className="flex items-center gap-2 rounded-lg bg-[#fdf2f8] px-3 py-2 text-left text-sm text-[#9d174d]"
          >
            <Palette size={16} className="shrink-0" />
            <span className="flex-1 min-w-0 truncate">
              Colour: page {s.colorRange} · rest in B/W
            </span>
            <span className="font-semibold underline underline-offset-2">Change</span>
          </button>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Seg
            options={[
              { v: "one", l: "One side" },
              { v: "both", l: "Both sides", disabled: item.sides < 2 || mixed },
            ]}
            value={s.duplex ? "both" : "one"}
            onChange={(v) => onChange({ duplex: v === "both" })}
          />
          <div className="flex items-center justify-between rounded-lg border border-line pl-3 h-[38px]">
            <span className="text-sm text-ink-2">Copies</span>
            <Stepper value={s.copies} min={1} onChange={(v) => onChange({ copies: v })} />
          </div>
        </div>
        {f.pages > 1 && (
          <button
            type="button"
            onClick={() => onPick("pages")}
            className="flex items-center justify-between rounded-lg border border-line px-3 h-10 text-sm"
          >
            <span className="text-ink-2 truncate">
              {s.range && chosen ? `Pages ${s.range}` : `All ${f.pages} pages`}
            </span>
            <span className="font-medium text-brand-dark whitespace-nowrap">Choose pages</span>
          </button>
        )}
      </div>

      <button
        type="button"
        aria-expanded={more}
        onClick={() => setMore(!more)}
        className="mt-2 flex w-full items-center justify-between gap-3 py-1.5 text-sm font-medium text-ink-2"
      >
        <span className="truncate">{extras.length ? extras.join(" · ") : finishing.length ? "Binding, lamination, paper size" : "More options"}</span>
        <ChevronDown size={17} className={`shrink-0 transition ${more ? "rotate-180" : ""}`} />
      </button>

      {more && (
        <div className="mt-1 space-y-3 border-t border-line pt-3">
          {finishing.length > 0 && (
            <Group label="Binding and lamination">
              {finishing.map((x) => {
                const on = s.finish.includes(x.id);
                return (
                  <button
                    key={x.id}
                    type="button"
                    className="chip h-auto min-h-9 py-1.5 text-left"
                    data-on={on}
                    onClick={() => onChange({ finish: on ? s.finish.filter((i) => i !== x.id) : [...s.finish, x.id] })}
                  >
                    {shortName(x)} <span className={`ml-1.5 ${on ? "text-white/70" : "text-muted"}`}>{price(x.price, rupees)}</span>
                  </button>
                );
              })}
            </Group>
          )}
          {f.pages > 1 && (
            <Group label="Pages on each side (saves paper, good for notes and slides)">
              {([1, 2, 4] as const).map((n) => (
                <button
                  key={n}
                  type="button"
                  className="chip"
                  data-on={s.perSide === n}
                  onClick={() => onChange({ perSide: n, ...(n > 1 ? { colorRange: "" } : {}) })}
                >
                  {n === 1 ? "1 (normal)" : n}
                </button>
              ))}
            </Group>
          )}
          {papers.length > 1 && (
            <Group label="Paper size">
              {papers.map((p) => (
                <button
                  key={p}
                  type="button"
                  className="chip"
                  data-on={s.paper === p}
                  onClick={() =>
                    onChange({
                      paper: p,
                      ...(offers(s.color, p) ? {} : { color: !s.color }),
                      ...(offers(true, p) && offers(false, p) ? {} : { colorRange: "" }),
                    })
                  }
                >
                  {p}
                </button>
              ))}
            </Group>
          )}
        </div>
      )}

      {item.ok ? (
        <p className="mt-2 text-xs text-muted">
          {parts
            .map((p) => `${p.sides * s.copies} ${parts.length > 1 ? (p.color ? "colour" : "B/W") + " " : ""}side${p.sides * s.copies > 1 ? "s" : ""} × ${rupees(p.svc!.price)}`)
            .join(" + ")}
          {item.finish.map((x) => ` + ${shortName(x.svc)}${x.qty > 1 ? ` × ${x.qty}` : ""} ${price(x.amount, rupees)}`)}
        </p>
      ) : (
        <p className="mt-2 text-xs text-danger">This shop doesn&apos;t offer this print type. Try another colour or paper size.</p>
      )}
      {count > 1 && index === 0 && (
        <button type="button" onClick={onApplyAll} className="mt-2 text-sm font-medium text-brand-dark underline underline-offset-2">
          Use these settings for all {count} files
        </button>
      )}
    </section>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs text-muted mb-1.5">{label}</p>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

function IconBtn({
  label,
  onClick,
  disabled,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={`grid place-items-center size-9 rounded-lg text-muted disabled:opacity-25 ${danger ? "hover:text-danger" : "hover:text-ink"}`}
    >
      {children}
    </button>
  );
}

function Seg({
  options,
  value,
  onChange,
}: {
  options: { v: string; l: string; disabled?: boolean }[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex gap-1 rounded-lg bg-paper border border-line p-0.5">
      {options.map((o) => (
        <button
          key={o.v}
          type="button"
          disabled={o.disabled}
          aria-pressed={value === o.v}
          onClick={() => onChange(o.v)}
          className={`flex-1 h-8 px-1 rounded-md text-sm font-medium whitespace-nowrap transition disabled:opacity-35 ${
            value === o.v ? "bg-ink text-white shadow-sm" : "text-ink-2"
          }`}
        >
          {o.l}
        </button>
      ))}
    </div>
  );
}
