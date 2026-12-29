"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Camera,
  ChevronRight,
  ChevronDown,
  CreditCard,
  Smartphone,
  FileText,
  Globe,
  MessageCircle,
  Home,
  IdCard,
  Image as ImageIcon,
  Loader2,
  MapPin,
  Plus,
  ShieldCheck,
  Store,
  Type,
  Users,
} from "lucide-react";
import { LogoMark } from "@/components/Logo";
import { Sheet, Stepper } from "@/components/Sheet";
import { findPrintService, isFinishing, rupees, round2 } from "@/lib/pricing";
import { cleanPhone } from "@/lib/phone";
import { MAX_FILE_MB, type PaymentMethod } from "@/lib/config";
import { payWithRazorpay } from "@/lib/razorpay-client";
import type { PrintSettings, PublicShop, Service } from "@/lib/types";
import { FriendlyError, LockedPdfError } from "@/lib/pdf-errors";
import { clearSharedFiles, rememberShop, sharedFiles } from "@/lib/share-inbox";
import { WhatsAppSheet } from "@/components/WhatsAppSheet";
import { FileCard, type PickMode } from "./FileCard";
import { Draft, filesKey, postJson } from "./draft";
import { price, priceFile, shortName, type CartFile, type SourceKind } from "./cart";

// Parts most customers don't open are fetched only when needed, so the page itself opens fast
const loadWebImages = () => import("./WebImageSheet").then((m) => m.WebImageSheet);
const loadPagePicker = () => import("./PagePicker").then((m) => m.PagePicker);
const WebImageSheet = dynamic(loadWebImages, { ssr: false });
const PagePicker = dynamic(loadPagePicker, { ssr: false });
const PasswordSheet = dynamic(() => import("./PasswordSheet").then((m) => m.PasswordSheet), { ssr: false });
const pdfTools = () => import("@/lib/pdf-client");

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
  const [sheet, setSheet] = useState<null | "text" | "web" | "idcard" | "whatsapp" | "checkout">(null);
  const [webOpened, setWebOpened] = useState(false);
  const [picking, setPicking] = useState<{ id: string; mode: PickMode } | null>(null);
  const [locked, setLocked] = useState<File[]>([]);
  const [together, setTogether] = useState<string[]>([]); // binding for all files as one book
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);

  const hasColor = !!findPrintService(services, { color: true, duplex: false, paper: "A4" });
  const hasBW = !!findPrintService(services, { color: false, duplex: false, paper: "A4" });
  const extraServices = services.filter((s) => s.category !== "print");
  const finishing = services.filter(isFinishing);
  const binding = services.filter((s) => s.category === "binding");
  const onlineReady = paymentMethods.includes("online");
  const cashOk = walkin && paymentMethods.includes("counter");
  const upiOk = paymentMethods.includes("upi");
  // From home you pay before coming (the shop's UPI, or online); cash is for people inside the shop.
  const canPay = onlineReady || upiOk || cashOk;
  const remoteBlocked = !walkin && (!shop.accepts_remote || !canPay);
  const blocked = paused || remoteBlocked;

  const defaultSettings = useCallback(
    (kind: SourceKind): PrintSettings => ({
      color: hasColor && (kind === "photo" || kind === "web" ? true : !hasBW),
      colorRange: "",
      duplex: false,
      paper: "A4",
      copies: 1,
      range: "",
      perSide: 1,
      finish: [],
    }),
    [hasColor, hasBW]
  );

  const addFile = useCallback(
    (f: Omit<CartFile, "id" | "settings"> & { settings?: Partial<PrintSettings> }) => {
      if (f.bytes.byteLength > MAX_FILE_MB * 1024 * 1024) {
        setError(`“${f.name}” is bigger than ${MAX_FILE_MB} MB. Try a smaller file.`);
        return;
      }
      const id = uid();
      setFiles((xs) => [...xs, { ...f, id, settings: { ...defaultSettings(f.kind), ...f.settings } }]);
      setError("");
      if (f.kind === "upload" && !f.preview) {
        // show the first page, so it's easy to tell files apart
        import("@/lib/pdf-view")
          .then(async (m) => {
            const doc = await m.openPdf(f.bytes);
            const preview = await m.pageThumb(doc, 0, 120);
            void doc.destroy();
            setFiles((xs) => xs.map((x) => (x.id === id ? { ...x, preview } : x)));
          })
          .catch(() => {});
      }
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
        const problems: string[] = [];
        for (const p of pdfs) {
          try {
            const read = await (await pdfTools()).readPdf(p);
            const { pages } = read;
            // too big to send as it is: big scans usually fit once they're saved at print quality
            const bytes = read.bytes.byteLength > MAX_FILE_MB * 1024 * 1024 ? await (await import("@/lib/shrink")).shrinkPdf(read.bytes) : read.bytes;
            addFile({ name: p.name, kind: "upload", bytes, pages });
          } catch (e) {
            if (e instanceof LockedPdfError) setLocked((xs) => [...xs, p]);
            else problems.push(`${p.name}: ${e instanceof FriendlyError ? e.message : "couldn't be read."}`);
          }
        }
        if (images.length) {
          const { bytes, pages } = await (await pdfTools()).imagesToPdf(images);
          addFile({
            name: images.length === 1 ? images[0].name || "Photo" : `${images.length} photos`,
            kind: "photo",
            bytes,
            pages,
            preview: URL.createObjectURL(images[0]),
          });
        }
        if (other.length) {
          problems.push(
            `${other.map((o) => o.name).join(", ")}: only PDFs and photos work for now. Open the file, choose Print → Save as PDF, then add it.`
          );
        }
        if (problems.length) throw new FriendlyError(problems.join(" "));
        void fromCamera;
      }),
    [addFile, run]
  );

  // Files shared from WhatsApp are waiting on the phone: add them once.
  const tookShared = useRef(false);
  useEffect(() => {
    rememberShop({ slug: shop.slug, name: shop.name, qr: walkin });
    if (tookShared.current) return;
    tookShared.current = true;
    sharedFiles().then(async (list) => {
      if (!list.length) return;
      await handlePicked(list);
      await clearSharedFiles();
    });
  }, [handlePicked, shop.slug, shop.name, walkin]);

  // Once the page has settled, get the PDF tools ready so the first file is quick
  useEffect(() => {
    const t = setTimeout(() => {
      void pdfTools();
      void loadPagePicker();
    }, 1500);
    return () => clearTimeout(t);
  }, []);

  // Files upload in the background from the moment the customer taps Continue
  const draft = useRef<Draft | null>(null);
  const dropDraft = useCallback(() => {
    draft.current?.discard();
    draft.current = null;
  }, []);
  const startDraft = () => {
    if (draft.current?.key === filesKey(files)) return draft.current;
    dropDraft();
    return (draft.current = new Draft(shop.slug, files));
  };
  useEffect(() => {
    // beforeunload comes first, while the page can still send reliably; phones often only give us pagehide
    window.addEventListener("beforeunload", dropDraft);
    window.addEventListener("pagehide", dropDraft);
    return () => {
      window.removeEventListener("beforeunload", dropDraft);
      window.removeEventListener("pagehide", dropDraft);
      dropDraft();
    };
  }, [dropDraft]);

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

  const priced = useMemo(() => files.map((f) => priceFile(f, services)), [files, services]);

  const svcLines = extraServices
    .filter((s) => (svcQty[s.id] ?? 0) > 0)
    .map((s) => ({ svc: s, qty: svcQty[s.id], amount: round2(svcQty[s.id] * s.price) }));

  // one book per set: if every file has the same number of copies, that many books
  const books = files.length && files.every((f) => f.settings.copies === files[0].settings.copies) ? files[0].settings.copies : 1;
  const togetherLines =
    files.length > 1
      ? binding.filter((s) => together.includes(s.id)).map((s) => ({ svc: s, qty: books, amount: round2(books * s.price) }))
      : [];

  const total = round2([...priced, ...svcLines, ...togetherLines].reduce((a, x) => a + x.amount, 0));
  const invalid = priced.some((p) => !p.ok);
  const itemCount = files.length + svcLines.length;

  /** Applies a change and drops combinations that can't be printed. */
  const withSettings = (f: CartFile, patch: Partial<PrintSettings>): CartFile => {
    const next = { ...f, settings: { ...f.settings, ...patch } };
    if (priceFile(next, services).sides < 2 || next.settings.colorRange) next.settings.duplex = false;
    return next;
  };
  const update = (id: string, patch: Partial<PrintSettings>) =>
    setFiles((xs) => xs.map((f) => (f.id === id ? withSettings(f, patch) : f)));
  const move = (i: number, by: -1 | 1) =>
    setFiles((xs) => {
      const n = [...xs];
      [n[i], n[i + by]] = [n[i + by], n[i]];
      return n;
    });
  const applyToAll = () =>
    setFiles((xs) => {
      // page choices belong to each file; everything else is copied
      const { color, duplex, paper, copies, perSide, finish } = xs[0].settings;
      return xs.map((f, i) => {
        if (i === 0) return f;
        const ps = f.pages > 1 ? perSide : 1;
        return withSettings(f, { color, duplex, paper, copies, perSide: ps, finish: [...finish], ...(ps > 1 ? { colorRange: "" } : {}) });
      });
    });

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
              ? "This shop can't take payment from home yet. Visit the shop and scan the Xero QR on the counter to order."
              : "This shop takes orders only inside the shop. Scan the QR on their counter."}
          </Banner>
        )}
        {!paused && !remoteBlocked && !services.some((s) => s.category === "print") && (
          <Banner tone="warn">This shop hasn&apos;t added its print prices yet. Please ask at the counter.</Banner>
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
            <Tile icon={<Globe />} label="From web" sub="Search, paste" onClick={() => {
              setWebOpened(true);
              setSheet("web");
            }} />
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
                  const { bytes, pages } = await (await pdfTools()).imagesToPdf(blobs);
                  addFile({ name: "Pasted image", kind: "web", bytes, pages, preview: URL.createObjectURL(blobs[0]) });
                })
              }
            />
          </div>
          <button
            type="button"
            onClick={() => setSheet("whatsapp")}
            className="mt-2 flex w-full items-center gap-3 rounded-xl border border-line bg-white px-3.5 py-3 text-left transition hover:border-brand/40 hover:bg-mint-2 active:scale-[.99]"
          >
            <MessageCircle size={22} className="text-brand shrink-0" />
            <span className="flex-1">
              <span className="block text-sm font-semibold">Files are in WhatsApp?</span>
              <span className="block text-xs text-muted">Share them straight to Xero</span>
            </span>
            <ChevronRight size={18} className="text-muted" />
          </button>
          <input
            ref={fileInput}
            type="file"
            multiple
            accept="application/pdf,image/*"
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
        {files.length > 1 && (
          <p className="px-1 text-sm text-ink-2">
            Prints in this order, 1 to {files.length}. Use the arrows to change it.
          </p>
        )}
        {priced.map((item, i) => (
          <FileCard
            key={item.file.id}
            item={item}
            index={i}
            count={files.length}
            services={services}
            finishing={finishing}
            onChange={(patch) => update(item.file.id, patch)}
            onMove={(by) => move(i, by)}
            onRemove={() => setFiles((xs) => xs.filter((x) => x.id !== item.file.id))}
            onPick={(mode) => setPicking({ id: item.file.id, mode })}
            onApplyAll={applyToAll}
          />
        ))}

        {files.length > 1 && binding.length > 0 && (
          <section className="card p-4">
            <h2 className="font-semibold">Put all {files.length} files together?</h2>
            <p className="text-sm text-muted">The shop joins them in the order above.</p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {binding.map((s) => {
                const on = together.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    className="chip h-auto min-h-9 py-1.5"
                    data-on={on}
                    onClick={() => setTogether(on ? together.filter((x) => x !== s.id) : [...together, s.id])}
                  >
                    {shortName(s)} <span className={`ml-1.5 ${on ? "text-white/70" : "text-muted"}`}>{price(s.price, rupees)}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Other services */}
        {extraServices.length > 0 && (
          <section className="card p-4">
            <h2 className="font-semibold">Other services</h2>
            <p className="text-sm text-muted">
              {finishing.length > 0 && files.length > 0
                ? "To bind or laminate a file above, use its own options."
                : "For papers and cards you're bringing with you."}
            </p>
            {Object.entries(
              extraServices.reduce<Record<string, Service[]>>((acc, s) => {
                (acc[s.category] ??= []).push(s);
                return acc;
              }, {})
            ).map(([cat, list]) => (
              <details key={cat} className="group border-b border-line last:border-0">
                <summary className="flex cursor-pointer list-none items-center gap-2 py-3 [&::-webkit-details-marker]:hidden">
                  <span className="font-medium">{CATEGORY_LABEL[cat] ?? cat}</span>
                  <span className="flex-1 text-sm text-muted">
                    {list.some((x) => (svcQty[x.id] ?? 0) > 0)
                      ? `${list.filter((x) => (svcQty[x.id] ?? 0) > 0).length} added`
                      : `from ${price(Math.min(...(list.some((x) => x.price > 0) ? list.filter((x) => x.price > 0) : list).map((x) => x.price)), rupees)}`}
                  </span>
                  <ChevronDown size={18} className="text-muted transition group-open:rotate-180" />
                </summary>
                <ul className="divide-y divide-line pb-2">
                  {list.map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p className="text-[15px] truncate">{s.name}</p>
                        <p className="text-sm text-muted">
                          {price(s.price, rupees)}
                          {s.unit !== "item" && s.price > 0 && ` / ${s.unit}`}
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
              </details>
            ))}
          </section>
        )}

        <p className="flex items-center justify-center gap-2 text-xs text-muted py-2">
          <ShieldCheck size={14} className="text-brand" /> Your files are deleted automatically after printing ·{" "}
          <a href="/terms" className="underline">
            Terms
          </a>{" "}
          ·{" "}
          <a href="/refunds" className="underline">
            Refunds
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
              disabled={invalid || !!busy || blocked || !canPay}
              onClick={() => {
                if (files.length) startDraft();
                setSheet("checkout");
              }}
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
            const { bytes, pages } = await (await pdfTools()).textToPdf(text, size, bold);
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
            const { bytes, pages } = await (await pdfTools()).idCardToPdf(front, back);
            addFile({ name: "ID card (front + back)", kind: "idcard", bytes, pages, preview: URL.createObjectURL(front) });
            setSheet(null);
          })
        }
      />

      {webOpened && <WebImageSheet
        open={sheet === "web"}
        onClose={() => setSheet(null)}
        onAddImages={async (blobs, name) => {
          const { bytes, pages } = await (await pdfTools()).imagesToPdf(blobs);
          addFile({ name, kind: "web", bytes, pages, preview: URL.createObjectURL(blobs[0]) });
        }}
      />}

      <WhatsAppSheet open={sheet === "whatsapp"} onClose={() => setSheet(null)} onPickFiles={() => fileInput.current?.click()} />

      {picking && files.some((f) => f.id === picking.id) && (
        <PagePicker
          key={picking.id + picking.mode}
          file={files.find((f) => f.id === picking.id)!}
          mode={picking.mode}
          onClose={() => setPicking(null)}
          onSave={(patch) => update(picking.id, patch)}
        />
      )}

      {locked[0] && (
        <PasswordSheet
          key={locked.length + locked[0].name}
          file={locked[0]}
          onClose={() => setLocked((xs) => xs.slice(1))}
          onUnlocked={({ bytes, pages }) => {
            addFile({ name: locked[0].name, kind: "upload", bytes, pages });
            setLocked((xs) => xs.slice(1));
          }}
        />
      )}

      <CheckoutSheet
        open={sheet === "checkout"}
        onClose={() => setSheet(null)}
        shop={shop}
        walkin={walkin}
        methods={paymentMethods}
        total={total}
        lines={[
          ...priced.flatMap((p, i) => [
            {
              label: `${files.length > 1 ? `${i + 1}. ` : ""}${p.file.name} · ${p.parts
                .map((x) => `${x.sides} ${x.color ? "colour" : "B/W"}`)
                .join(" + ")}${p.file.settings.copies > 1 ? ` × ${p.file.settings.copies}` : ""}${p.file.settings.duplex ? " · both sides" : ""}`,
              amount: p.printAmount,
            },
            ...p.finish.map((x) => ({ label: `   ${x.svc.name}${x.qty > 1 ? ` × ${x.qty}` : ""}`, amount: x.amount })),
          ]),
          ...togetherLines.map((l) => ({ label: `All files together · ${l.svc.name}${l.qty > 1 ? ` × ${l.qty}` : ""}`, amount: l.amount })),
          ...svcLines.map((l) => ({ label: `${l.svc.name} × ${l.qty}`, amount: l.amount })),
        ]}
        onPlace={async (customer, payment, note, setProgress) => {
          const mine = startDraft();
          const show = (p: number) => files.length && setProgress(p < 100 ? `Uploading… ${p}%` : "Saving your order…");
          mine.onProgress = show;
          setProgress("Saving your order…");
          if (files.length) show(mine.percent);
          const prep = await mine.done.catch((e) => {
            dropDraft(); // the next tap starts fresh
            throw e;
          });
          setProgress("Saving your order…");
          type Placed = { orderId: string; token: string; razorpay?: Parameters<typeof payWithRazorpay>[2] };
          const res = await postJson<Placed>("/api/orders/submit", {
            orderId: prep.orderId,
            token: prep.token,
            source: walkin ? "walkin" : "remote",
            payment_method: payment,
            customer,
            note,
            total,
            files: files.map((f, i) => ({
              path: prep.uploads[i].path,
              name: f.name,
              pages: prep.pages[i],
              source_kind: f.kind,
              range: f.settings.perSide > 1 ? "" : f.settings.range,
              color: f.settings.color,
              color_range: f.settings.perSide > 1 ? "" : f.settings.colorRange,
              per_side: f.settings.perSide,
              finish: f.settings.finish,
              duplex: f.settings.duplex,
              paper: f.settings.paper,
              copies: f.settings.copies,
            })),
            services: [
              ...togetherLines.map((l) => ({ id: l.svc.id, qty: l.qty, all: true })),
              ...svcLines.map((l) => ({ id: l.svc.id, qty: l.qty })),
            ],
          }).catch((e: FriendlyError) => {
            if (e.status === 409) router.refresh(); // prices changed: load the new ones, the files stay uploaded
            else if (e.status) dropDraft();
            throw e;
          });
          draft.current = null; // placed: these files now belong to the order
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
          <img src={url} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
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

  const phoneOk = !!cleanPhone(phone);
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
                await onPlace({ name: name.trim(), phone: cleanPhone(phone) }, payment!, note.trim(), setProgress);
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
            type="tel"
            autoComplete="tel"
            placeholder="10-digit number"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
          {phone.replace(/\s/g, "").length >= 10 && !phoneOk && <p className="mt-1 text-sm text-danger">Enter a 10-digit mobile number.</p>}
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
              <span className="text-ink-2 truncate whitespace-pre">{l.label}</span>
              <span className="tabular-nums">{price(l.amount, rupees)}</span>
            </div>
          ))}
          <div className="mt-2 pt-2 border-t border-line space-y-0.5">
            <div className="flex justify-between text-ink-2">
              <span>MRP (all taxes included)</span>
              <span className="tabular-nums">{rupees(total)}</span>
            </div>
            <div className="flex justify-between text-ink-2">
              <span>Discount</span>
              <span className="tabular-nums">₹0</span>
            </div>
            <div className="flex justify-between text-base font-semibold">
              <span>You pay</span>
              <span className="tabular-nums">{rupees(total)}</span>
            </div>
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
