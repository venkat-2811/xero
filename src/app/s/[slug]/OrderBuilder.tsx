"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Camera,
  ChevronRight,
  CreditCard,
  Smartphone,
  FileText,
  Globe,
  Home,
  IdCard,
  Image as ImageIcon,
  Loader2,
  MapPin,
  Plus,
  ShieldCheck,
  Store,
  Trash2,
  Type,
  Users,
} from "lucide-react";
import { LogoMark } from "@/components/Logo";
import { Sheet, Stepper } from "@/components/Sheet";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { findPrintService, parsePageRange, rupees, round2 } from "@/lib/pricing";
import { MAX_FILE_MB, type PaymentMethod } from "@/lib/config";
import { payWithRazorpay } from "@/lib/razorpay-client";
import type { PrintSettings, PublicShop, Service } from "@/lib/types";
import { FriendlyError, idCardToPdf, imagesToPdf, readPdf, textToPdf } from "@/lib/pdf-client";
import { WebImageSheet } from "./WebImageSheet";

type SourceKind = "upload" | "photo" | "text" | "web" | "idcard";
type CartFile = {
  id: string;
  name: string;
  kind: SourceKind;
  bytes: Uint8Array;
  pages: number;
  preview?: string;
  settings: PrintSettings;
};

const uid = () => Math.random().toString(36).slice(2, 10);

const CATEGORY_LABEL: Record<string, string> = {
  lamination: "Lamination",
  binding: "Binding",
  photo: "Photos",
  scan: "Scanning",
  other: "Other services",
};

export default function OrderBuilder({
  shop,
  services,
  inQueue,
  walkin,
  paymentMethods,
  paused = false,
}: {
  paused?: boolean;
  shop: PublicShop;
  services: Service[];
  inQueue: number;
  walkin: boolean;
  paymentMethods: PaymentMethod[];
}) {
  const router = useRouter();
  const [files, setFiles] = useState<CartFile[]>([]);
  const [svcQty, setSvcQty] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [sheet, setSheet] = useState<null | "text" | "web" | "idcard" | "checkout">(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);

  const hasColor = !!findPrintService(services, { color: true, duplex: false, paper: "A4" });
  const hasBW = !!findPrintService(services, { color: false, duplex: false, paper: "A4" });
  const hasA3 = !!findPrintService(services, { color: false, duplex: false, paper: "A3" }) ||
    !!findPrintService(services, { color: true, duplex: false, paper: "A3" });
  const extraServices = services.filter((s) => s.category !== "print");
  const onlineReady = paymentMethods.includes("online");
  const cashOk = walkin && paymentMethods.includes("counter");
  // From home you can only order once online payment is live; cash is for people inside the shop.
  const remoteBlocked = !walkin && (!shop.accepts_remote || !onlineReady);
  const blocked = paused || remoteBlocked;

  const defaultSettings = useCallback(
    (kind: SourceKind): PrintSettings => ({
      color: hasColor && (kind === "photo" || kind === "web" ? true : !hasBW),
      duplex: false,
      paper: "A4",
      copies: 1,
      range: "",
    }),
    [hasColor, hasBW]
  );

  const addFile = useCallback(
    (f: Omit<CartFile, "id" | "settings"> & { settings?: Partial<PrintSettings> }) => {
      if (f.bytes.byteLength > MAX_FILE_MB * 1024 * 1024) {
        setError(`“${f.name}” is bigger than ${MAX_FILE_MB} MB. Try a smaller file.`);
        return;
      }
      setFiles((xs) => [...xs, { ...f, id: uid(), settings: { ...defaultSettings(f.kind), ...f.settings } }]);
      setError("");
    },
    [defaultSettings]
  );

  const run = useCallback(async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof FriendlyError ? e.message : "Something went wrong with that file. Please try another.");
      console.error(e);
    } finally {
      setBusy(null);
    }
  }, []);

  const handlePicked = useCallback(
    (list: FileList | File[], fromCamera = false) =>
      run("Preparing your files…", async () => {
        const arr = Array.from(list);
        const images = arr.filter((f) => f.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|gif)$/i.test(f.name));
        const pdfs = arr.filter((f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name));
        const other = arr.filter((f) => !images.includes(f) && !pdfs.includes(f));
        for (const p of pdfs) {
          const { bytes, pages } = await readPdf(p);
          addFile({ name: p.name, kind: "upload", bytes, pages });
        }
        if (images.length) {
          const { bytes, pages } = await imagesToPdf(images);
          addFile({
            name: images.length === 1 ? images[0].name || "Photo" : `${images.length} photos`,
            kind: "photo",
            bytes,
            pages,
            preview: URL.createObjectURL(images[0]),
          });
        }
        if (other.length) {
          throw new FriendlyError(
            `${other.map((o) => o.name).join(", ")}: Word/PowerPoint files aren't supported yet. Save them as PDF and add again.`
          );
        }
        void fromCamera;
      }),
    [addFile, run]
  );

  // Ctrl+V / paste a copied image anywhere on the page
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const imgs = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
      if (imgs.length && !sheet) {
        e.preventDefault();
        handlePicked(imgs);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [handlePicked, sheet]);

  const priced = useMemo(
    () =>
      files.map((f) => {
        const pages = parsePageRange(f.settings.range, f.pages);
        const svc = findPrintService(services, f.settings);
        const sides = pages ? pages.length * f.settings.copies : 0;
        return { file: f, pages, svc, sides, amount: svc ? round2(sides * svc.price) : 0 };
      }),
    [files, services]
  );

  const svcLines = extraServices
    .filter((s) => (svcQty[s.id] ?? 0) > 0)
    .map((s) => ({ svc: s, qty: svcQty[s.id], amount: round2(svcQty[s.id] * s.price) }));

  const subtotal = round2(priced.reduce((a, p) => a + p.amount, 0) + svcLines.reduce((a, l) => a + l.amount, 0));
  const total = subtotal;
  const invalid = priced.some((p) => !p.pages || !p.svc);
  const itemCount = files.length + svcLines.length;

  const update = (id: string, patch: Partial<PrintSettings>) =>
    setFiles((xs) => xs.map((f) => (f.id === id ? { ...f, settings: { ...f.settings, ...patch } } : f)));

  return (
    <main className="min-h-dvh bg-paper pb-32">
      {/* Shop header */}
      <header className="bg-ink text-white">
        <div className="mx-auto max-w-2xl px-4 pt-4 pb-6">
          <div className="flex items-center justify-between">
            <a href="/shops" className="inline-flex items-center gap-2 text-sm text-slate-300">
              <LogoMark size={22} inverse />
              xero
            </a>
            {walkin ? (
              <span className="pill bg-brand-2/15 text-brand-2">
                <Store size={12} /> You&apos;re at the shop
              </span>
            ) : (
              <span className="pill bg-white/10 text-slate-200">
                <Home size={12} /> Order now, collect at shop
              </span>
            )}
          </div>
          <h1 className="mt-4 text-[28px] leading-tight font-bold">{shop.name}</h1>
          <p className="mt-1 text-sm text-slate-300 flex items-center gap-1.5">
            <MapPin size={14} /> {[shop.area, shop.city].filter(Boolean).join(", ")}
          </p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {shop.is_open ? (
              <span className="pill bg-brand-2 text-ink">● Open now</span>
            ) : (
              <span className="pill bg-white/15 text-white">Closed now</span>
            )}
            <span className="pill bg-white/10 text-slate-200">
              <Users size={12} /> {inQueue === 0 ? "No queue right now" : `${inQueue} ahead in queue`}
            </span>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-2xl px-4 -mt-3 space-y-4">
        {paused && (
          <Banner tone="warn">This shop isn&apos;t taking orders on Xero right now. Please ask at the counter.</Banner>
        )}
        {!paused && remoteBlocked && (
          <Banner tone="warn">
            {shop.accepts_remote
              ? "Ordering from home is coming soon (online payment). For now, visit the shop and scan the Xero QR on the counter to order and pay cash."
              : "This shop takes orders only inside the shop. Scan the QR on their counter."}
          </Banner>
        )}
        {!shop.is_open && !remoteBlocked && (
          <Banner tone="warn">
            The shop is closed right now. You can still place your order — it will be printed when they open.
          </Banner>
        )}

        {/* Add tiles */}
        <section className="card p-4">
          <h2 className="font-semibold">What do you want to print?</h2>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <Tile icon={<FileText />} label="Files" sub="PDF, photos" onClick={() => fileInput.current?.click()} />
            <Tile icon={<Camera />} label="Camera" sub="Click a photo" onClick={() => cameraInput.current?.click()} />
            <Tile icon={<Globe />} label="From web" sub="Search, paste" onClick={() => setSheet("web")} />
            <Tile icon={<Type />} label="Type text" sub="Any language" onClick={() => setSheet("text")} />
            <Tile icon={<IdCard />} label="ID card" sub="Front + back" onClick={() => setSheet("idcard")} />
            <Tile
              icon={<ImageIcon />}
              label="Paste"
              sub="Copied image"
              onClick={() =>
                run("Reading clipboard…", async () => {
                  const blobs: Blob[] = [];
                  try {
                    for (const it of await navigator.clipboard.read()) {
                      const t = it.types.find((x) => x.startsWith("image/"));
                      if (t) blobs.push(await it.getType(t));
                    }
                  } catch {
                    throw new FriendlyError("Allow clipboard access, or long-press the image → Copy image, then try again.");
                  }
                  if (!blobs.length) throw new FriendlyError("No copied image found. Copy an image first, then tap Paste.");
                  const { bytes, pages } = await imagesToPdf(blobs);
                  addFile({ name: "Pasted image", kind: "web", bytes, pages, preview: URL.createObjectURL(blobs[0]) });
                })
              }
            />
          </div>
          <input
            ref={fileInput}
            type="file"
            multiple
            accept="application/pdf,image/*,.doc,.docx,.ppt,.pptx"
            hidden
            onChange={(e) => {
              if (e.target.files?.length) handlePicked(e.target.files);
              e.target.value = "";
            }}
          />
          <input
            ref={cameraInput}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(e) => {
              if (e.target.files?.length) handlePicked(e.target.files, true);
              e.target.value = "";
            }}
          />
          {busy && (
            <p className="mt-3 flex items-center gap-2 text-sm text-ink-2">
              <Loader2 size={16} className="animate-spin text-brand" /> {busy}
            </p>
          )}
          {error && (
            <p className="mt-3 flex items-start gap-2 text-sm text-danger">
              <AlertCircle size={16} className="shrink-0 mt-0.5" /> {error}
            </p>
          )}
        </section>

        {/* Cart */}
        {priced.map(({ file: f, pages, svc, amount }) => (
          <section key={f.id} className="card p-4 animate-pop">
            <div className="flex items-start gap-3">
              <div className="size-12 shrink-0 rounded-xl bg-paper border border-line overflow-hidden grid place-items-center text-ink-2">
                {f.preview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={f.preview} alt="" className="size-full object-cover" />
                ) : f.kind === "text" ? (
                  <Type size={20} />
                ) : f.kind === "idcard" ? (
                  <IdCard size={20} />
                ) : (
                  <FileText size={20} />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-medium truncate">{f.name}</p>
                <p className="text-sm text-muted">
                  {f.pages} page{f.pages > 1 ? "s" : ""}
                  {pages && pages.length !== f.pages && ` · printing ${pages.length}`}
                </p>
              </div>
              <div className="text-right">
                <p className="font-semibold">{rupees(amount)}</p>
                <button
                  onClick={() => setFiles((xs) => xs.filter((x) => x.id !== f.id))}
                  className="mt-1 text-muted hover:text-danger"
                  aria-label={`Remove ${f.name}`}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <Seg
                options={[
                  { v: false, l: "B/W", disabled: !hasBW },
                  { v: true, l: "Colour", disabled: !hasColor },
                ]}
                value={f.settings.color}
                onChange={(v) => update(f.id, { color: v })}
              />
              <Seg
                options={[
                  { v: false, l: "One side" },
                  { v: true, l: "Both sides", disabled: f.pages < 2 },
                ]}
                value={f.settings.duplex}
                onChange={(v) => update(f.id, { duplex: v })}
              />
              {hasA3 && (
                <Seg
                  options={[
                    { v: "A4", l: "A4" },
                    { v: "A3", l: "A3" },
                  ]}
                  value={f.settings.paper}
                  onChange={(v) => update(f.id, { paper: v as "A4" | "A3" })}
                />
              )}
              <div className="flex items-center justify-between rounded-lg border border-line px-3 h-9">
                <span className="text-sm text-ink-2">Copies</span>
                <Stepper value={f.settings.copies} min={1} onChange={(v) => update(f.id, { copies: v })} />
              </div>
            </div>

            {f.pages > 1 && (
              <div className="mt-2">
                <input
                  className={`input h-10 text-sm ${pages ? "" : "border-danger focus:border-danger focus:ring-red-100"}`}
                  placeholder={`Pages: all ${f.pages}  (or e.g. 1-3, 5)`}
                  value={f.settings.range}
                  onChange={(e) => update(f.id, { range: e.target.value })}
                  inputMode="text"
                />
              </div>
            )}
            {svc && pages && (
              <p className="mt-2 text-xs text-muted">
                {pages.length} page{pages.length > 1 ? "s" : ""} × {f.settings.copies} cop
                {f.settings.copies > 1 ? "ies" : "y"} × {rupees(svc.price)} ({svc.name})
              </p>
            )}
            {!svc && <p className="mt-2 text-xs text-danger">This shop doesn&apos;t offer this print type.</p>}
            {!pages && <p className="mt-2 text-xs text-danger">Check the page numbers (this file has {f.pages}).</p>}
          </section>
        ))}

        {/* Other services */}
        {extraServices.length > 0 && (
          <section className="card p-4">
            <h2 className="font-semibold">Add services</h2>
            <p className="text-sm text-muted">Lamination, binding, photos and more — prices set by the shop.</p>
            {Object.entries(
              extraServices.reduce<Record<string, Service[]>>((acc, s) => {
                (acc[s.category] ??= []).push(s);
                return acc;
              }, {})
            ).map(([cat, list]) => (
              <div key={cat} className="mt-4">
                <p className="text-xs font-semibold tracking-wide text-muted uppercase">{CATEGORY_LABEL[cat] ?? cat}</p>
                <ul className="mt-1 divide-y divide-line">
                  {list.map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p className="text-[15px] truncate">{s.name}</p>
                        <p className="text-sm text-muted">
                          {rupees(s.price)}
                          {s.unit !== "item" && ` / ${s.unit}`}
                        </p>
                      </div>
                      {(svcQty[s.id] ?? 0) > 0 ? (
                        <Stepper value={svcQty[s.id]} onChange={(v) => setSvcQty((q) => ({ ...q, [s.id]: v }))} />
                      ) : (
                        <button
                          className="chip text-brand-dark border-brand/30 bg-mint-2"
                          onClick={() => setSvcQty((q) => ({ ...q, [s.id]: 1 }))}
                        >
                          <Plus size={14} className="mr-1" /> Add
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        )}

        <p className="flex items-center justify-center gap-2 text-xs text-muted py-2">
          <ShieldCheck size={14} className="text-brand" /> Your files are deleted automatically after printing ·{" "}
          <a href="/policies" className="underline">
            Terms &amp; refunds
          </a>
        </p>
      </div>

      {/* Sticky total bar */}
      {itemCount > 0 && (
        <div className="fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-line pb-[env(safe-area-inset-bottom)]">
          <div className="mx-auto max-w-2xl px-4 py-3 flex items-center gap-3">
            <div className="flex-1">
              <p className="text-xs text-muted">
                {itemCount} item{itemCount > 1 ? "s" : ""}
              </p>
              <p className="text-xl font-bold font-display">{rupees(total)}</p>
            </div>
            <button
              className="btn-primary btn-lg"
              disabled={invalid || !!busy || blocked || (!onlineReady && !cashOk)}
              onClick={() => setSheet("checkout")}
            >
              Continue <ChevronRight size={18} />
            </button>
          </div>
        </div>
      )}

      <TextSheet
        open={sheet === "text"}
        onClose={() => setSheet(null)}
        onAdd={(text, size, bold) =>
          run("Making your page…", async () => {
            const { bytes, pages } = await textToPdf(text, size, bold);
            const first = text.trim().split("\n")[0].slice(0, 30) || "Typed text";
            addFile({ name: first, kind: "text", bytes, pages });
            setSheet(null);
          })
        }
      />

      <IdCardSheet
        open={sheet === "idcard"}
        onClose={() => setSheet(null)}
        onAdd={(front, back) =>
          run("Laying out your card…", async () => {
            const { bytes, pages } = await idCardToPdf(front, back);
            addFile({ name: "ID card (front + back)", kind: "idcard", bytes, pages, preview: URL.createObjectURL(front) });
            setSheet(null);
          })
        }
      />

      <WebImageSheet
        open={sheet === "web"}
        onClose={() => setSheet(null)}
        onAddImages={async (blobs, name) => {
          const { bytes, pages } = await imagesToPdf(blobs);
          addFile({ name, kind: "web", bytes, pages, preview: URL.createObjectURL(blobs[0]) });
        }}
      />

      <CheckoutSheet
        open={sheet === "checkout"}
        onClose={() => setSheet(null)}
        shop={shop}
        walkin={walkin}
        methods={paymentMethods}
        total={total}
        lines={[
          ...priced.map((p) => ({
            label: `${p.file.name} · ${p.pages?.length ?? 0}p × ${p.file.settings.copies} · ${p.file.settings.color ? "Colour" : "B/W"}${p.file.settings.duplex ? " · both sides" : ""}`,
            amount: p.amount,
          })),
          ...svcLines.map((l) => ({ label: `${l.svc.name} × ${l.qty}`, amount: l.amount })),
        ]}
        onPlace={async (customer, payment, note, setProgress) => {
          const sb = supabaseBrowser();
          setProgress("Starting your order…");
          const prep = await postJson("/api/orders/prepare", { slug: shop.slug, count: files.length });
          for (let i = 0; i < files.length; i++) {
            setProgress(`Uploading ${i + 1} of ${files.length}…`);
            const up = prep.uploads[i];
            const { error } = await sb.storage
              .from("jobs")
              .uploadToSignedUrl(up.path, up.token, new Blob([files[i].bytes as BlobPart], { type: "application/pdf" }), {
                contentType: "application/pdf",
              });
            if (error) throw new FriendlyError(`Upload failed for “${files[i].name}”. Check your internet and try again.`);
          }
          setProgress("Saving your order…");
          const res = await postJson("/api/orders/submit", {
            orderId: prep.orderId,
            token: prep.token,
            source: walkin ? "walkin" : "remote",
            payment_method: payment,
            customer,
            note,
            files: files.map((f, i) => ({
              path: prep.uploads[i].path,
              name: f.name,
              source_kind: f.kind,
              range: f.settings.range,
              color: f.settings.color,
              duplex: f.settings.duplex,
              paper: f.settings.paper,
              copies: f.settings.copies,
            })),
            services: svcLines.map((l) => ({ id: l.svc.id, qty: l.qty })),
          });
          try {
            const saved = JSON.parse(localStorage.getItem("xero_orders") || "[]");
            saved.unshift({ id: res.orderId, t: res.token, shop: shop.name, at: Date.now() });
            localStorage.setItem("xero_orders", JSON.stringify(saved.slice(0, 20)));
            localStorage.setItem("xero_customer", JSON.stringify(customer));
          } catch {}
          if (res.razorpay) {
            setProgress("Opening payment…");
            await payWithRazorpay(res.orderId, res.token, res.razorpay).catch(() => false);
          }
          router.replace(`/o/${res.orderId}?t=${res.token}`);
        }}
      />
    </main>
  );
}

async function postJson(url: string, body: unknown) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new FriendlyError(json.error || "Something went wrong. Please try again.");
  return json;
}

function Tile({ icon, label, sub, onClick }: { icon: React.ReactNode; label: string; sub: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="flex flex-col items-center justify-center gap-1 rounded-xl border border-line bg-white py-3.5 px-1 text-center transition hover:border-brand/40 hover:bg-mint-2 active:scale-[.97]"
    >
      <span className="text-brand [&>svg]:size-6">{icon}</span>
      <span className="text-sm font-semibold text-ink leading-tight">{label}</span>
      <span className="text-[11px] text-muted leading-tight">{sub}</span>
    </button>
  );
}

function Seg<T extends string | boolean>({
  options,
  value,
  onChange,
}: {
  options: { v: T; l: string; disabled?: boolean }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-1 rounded-lg bg-paper border border-line p-0.5">
      {options.map((o) => (
        <button
          key={String(o.v)}
          type="button"
          disabled={o.disabled}
          onClick={() => onChange(o.v)}
          className={`h-8 rounded-md text-sm font-medium transition disabled:opacity-35 ${
            value === o.v ? "bg-ink text-white shadow-sm" : "text-ink-2"
          }`}
        >
          {o.l}
        </button>
      ))}
    </div>
  );
}

function Banner({ tone, children }: { tone: "warn"; children: React.ReactNode }) {
  void tone;
  return (
    <div className="flex items-start gap-2 rounded-xl bg-warn-bg text-warn px-4 py-3 text-sm font-medium">
      <AlertCircle size={16} className="shrink-0 mt-0.5" /> <span>{children}</span>
    </div>
  );
}

function TextSheet({
  open,
  onClose,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  onAdd: (text: string, size: number, bold: boolean) => void;
}) {
  const [text, setText] = useState("");
  const [size, setSize] = useState(13);
  const [bold, setBold] = useState(false);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Type something to print"
      footer={
        <button className="btn-primary w-full btn-lg" disabled={!text.trim()} onClick={() => onAdd(text, size, bold)}>
          Add to print
        </button>
      }
    >
      <textarea
        className="input h-56 py-3 leading-relaxed resize-none"
        placeholder="Type or paste text here — a letter, notes, an address label… Telugu, Hindi and English all work."
        value={text}
        onChange={(e) => setText(e.target.value)}
        style={{ fontSize: Math.max(14, size + 1), fontWeight: bold ? 600 : 400 }}
        autoFocus
      />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted mr-1">Size</span>
        {[
          [11, "Small"],
          [13, "Normal"],
          [16, "Large"],
          [22, "Huge"],
        ].map(([v, l]) => (
          <button key={v} className="chip" data-on={size === v} onClick={() => setSize(v as number)}>
            {l}
          </button>
        ))}
        <button className="chip ml-auto font-bold" data-on={bold} onClick={() => setBold(!bold)}>
          B
        </button>
      </div>
    </Sheet>
  );
}

function IdCardSheet({
  open,
  onClose,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  onAdd: (front: Blob, back: Blob | null) => void;
}) {
  const [front, setFront] = useState<File | null>(null);
  const [back, setBack] = useState<File | null>(null);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="ID card · front + back on one page"
      footer={
        <button className="btn-primary w-full btn-lg" disabled={!front} onClick={() => front && onAdd(front, back)}>
          Add ID card page
        </button>
      }
    >
      <p className="text-sm text-muted">
        For Aadhaar, PAN, voter ID, licence… Both sides print at real card size on one sheet, ready to cut and laminate.
      </p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <CardPick label="Front side" file={front} onPick={setFront} />
        <CardPick label="Back side (optional)" file={back} onPick={setBack} />
      </div>
      <p className="mt-3 text-xs text-muted">
        Tip: crop the photo close to the card edges for the best result. Add lamination from the services list.
      </p>
    </Sheet>
  );
}

function CardPick({ label, file, onPick }: { label: string; file: File | null; onPick: (f: File) => void }) {
  const url = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  return (
    <label className="block cursor-pointer">
      <span className="label">{label}</span>
      <span className="grid place-items-center aspect-[85.6/54] rounded-xl border-2 border-dashed border-line bg-paper overflow-hidden hover:border-brand/50">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="" className="size-full object-cover" />
        ) : (
          <span className="flex flex-col items-center text-muted text-xs gap-1">
            <Camera size={22} /> Tap to add
          </span>
        )}
      </span>
      <input
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onPick(f);
          e.target.value = "";
        }}
      />
    </label>
  );
}

function CheckoutSheet({
  open,
  onClose,
  shop,
  walkin,
  methods,
  lines,
  total,
  onPlace,
}: {
  open: boolean;
  onClose: () => void;
  shop: PublicShop;
  walkin: boolean;
  methods: PaymentMethod[];
  lines: { label: string; amount: number }[];
  total: number;
  onPlace: (
    customer: { name: string; phone: string },
    payment: PaymentMethod,
    note: string,
    setProgress: (s: string) => void
  ) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const onlineReady = methods.includes("online");
  const cashOk = walkin && methods.includes("counter");
  const upiOk = methods.includes("upi");
  const [payment, setPayment] = useState<PaymentMethod | undefined>(
    onlineReady ? "online" : upiOk ? "upi" : cashOk ? "counter" : undefined
  );
  const [payNote, setPayNote] = useState("");
  const [progress, setProgress] = useState<string | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    try {
      const c = JSON.parse(localStorage.getItem("xero_customer") || "null");
      if (c) {
        setName(c.name ?? "");
        setPhone(c.phone ?? "");
      }
    } catch {}
  }, []);

  const phoneOk = phone.replace(/\D/g, "").length === 10;
  const canPlace = !!payment && name.trim().length >= 2 && (walkin ? !phone || phoneOk : phoneOk) && !progress;

  return (
    <Sheet
      open={open}
      onClose={() => !progress && onClose()}
      title="Almost done"
      footer={
        <>
          {err && (
            <p className="mb-2 flex items-start gap-2 text-sm text-danger">
              <AlertCircle size={16} className="shrink-0 mt-0.5" /> {err}
            </p>
          )}
          <button
            className="btn-primary w-full btn-lg"
            disabled={!canPlace}
            onClick={async () => {
              setErr("");
              try {
                await onPlace({ name: name.trim(), phone: phone.replace(/\D/g, "") }, payment!, note.trim(), setProgress);
              } catch (e) {
                setErr(e instanceof Error ? e.message : "Something went wrong.");
                setProgress(null);
              }
            }}
          >
            {progress ? (
              <>
                <Loader2 size={18} className="animate-spin" /> {progress}
              </>
            ) : (
              <>
                {payment === "online"
                  ? `Pay ${rupees(total)}`
                  : payment === "upi"
                    ? `Place order · pay ${rupees(total)} by UPI`
                    : `Place order · pay ${rupees(total)} at counter`}
              </>
            )}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <div>
          <label className="label" htmlFor="cn">
            Your name <span className="text-muted font-normal">(the shop calls this out)</span>
          </label>
          <input id="cn" className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        </div>
        <div>
          <label className="label" htmlFor="cp">
            Mobile number {walkin && <span className="text-muted font-normal">(optional)</span>}
          </label>
          <input
            id="cp"
            className="input"
            inputMode="tel"
            autoComplete="tel"
            placeholder="10-digit number"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </div>

        <div>
          <p className="label">Payment</p>
          <div className="grid gap-2">
            <PayOption
              on={payment === "online"}
              disabled={!onlineReady}
              badge={onlineReady ? undefined : "Coming soon"}
              onClick={() => {
                if (onlineReady) {
                  setPayment("online");
                  setPayNote("");
                } else setPayNote(upiOk ? "Online payment is coming soon. Pay the shop by UPI for now." : "Online payment is coming soon. Please pay cash at the shop for now.");
              }}
              icon={<CreditCard size={18} />}
              title="Pay online"
              sub="UPI, GPay, PhonePe, cards · you join the queue instantly"
            />
            {upiOk && (
              <PayOption
                on={payment === "upi"}
                onClick={() => {
                  setPayment("upi");
                  setPayNote("");
                }}
                icon={<Smartphone size={18} />}
                title="Pay shop by UPI"
                sub="GPay, PhonePe, Paytm · goes straight to the shop. They print once they see it."
              />
            )}
            {methods.includes("counter") && (
              <PayOption
                on={payment === "counter"}
                disabled={!cashOk}
                onClick={() => {
                  if (cashOk) {
                    setPayment("counter");
                    setPayNote("");
                  } else setPayNote("Cash is only for customers inside the shop. Scan the Xero QR on the shop counter.");
                }}
                icon={<Store size={18} />}
                title="Pay at shop (cash)"
                sub={
                  cashOk
                    ? "Pay at the counter. The shop prints your order once you've paid."
                    : "Only when you're inside the shop"
                }
              />
            )}
            {payNote && <p className="text-sm text-warn font-medium">{payNote}</p>}
          </div>
        </div>

        <div>
          <label className="label" htmlFor="nt">
            Note for the shop <span className="text-muted font-normal">(optional)</span>
          </label>
          <input
            id="nt"
            className="input"
            placeholder="e.g. staple each set separately"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        <div className="rounded-xl bg-paper border border-line p-3 text-sm">
          {lines.map((l, i) => (
            <div key={i} className="flex justify-between gap-3 py-0.5">
              <span className="text-ink-2 truncate">{l.label}</span>
              <span className="tabular-nums">{rupees(l.amount)}</span>
            </div>
          ))}
          <div className="mt-2 pt-2 border-t border-line flex justify-between font-semibold">
            <span>Total</span>
            <span>{rupees(total)}</span>
          </div>
        </div>
      </div>
    </Sheet>
  );
}

function PayOption({
  on,
  onClick,
  icon,
  title,
  sub,
  disabled = false,
  badge,
}: {
  on: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  sub: string;
  disabled?: boolean;
  badge?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-disabled={disabled}
      className={`flex items-center gap-3 rounded-xl border p-3 text-left transition ${
        on ? "border-brand bg-mint-2 ring-4 ring-mint" : "border-line bg-white"
      } ${disabled ? "opacity-60" : ""}`}
    >
      <span className={`grid place-items-center size-9 rounded-lg ${on ? "bg-brand text-white" : "bg-paper text-ink-2"}`}>
        {icon}
      </span>
      <span className="flex-1">
        <span className="flex items-center gap-2 font-semibold text-[15px]">
          {title}
          {badge && <span className="pill bg-warn-bg text-warn text-[11px]">{badge}</span>}
        </span>
        <span className="block text-xs text-muted">{sub}</span>
      </span>
      <span className={`size-5 rounded-full border-2 ${on ? "border-brand bg-brand shadow-[inset_0_0_0_3px_#fff]" : "border-line"}`} />
    </button>
  );
}
