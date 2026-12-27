"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { Check, Loader2, Palette } from "lucide-react";
import { Sheet } from "@/components/Sheet";
import { formatPages, parsePageRange } from "@/lib/pricing";
import type { PrintSettings } from "@/lib/types";
import type { CartFile } from "./cart";
import type { PickMode } from "./FileCard";

/** See the pages, tap the ones to print, or the ones to print in colour. */
export function PagePicker({
  file,
  mode,
  onClose,
  onSave,
}: {
  file: CartFile;
  mode: PickMode;
  onClose: () => void;
  onSave: (patch: Partial<PrintSettings>) => void;
}) {
  const colour = mode === "colour";
  const printing = parsePageRange(file.settings.range, file.pages) ?? [];
  // when choosing colour pages, show only the pages being printed
  const pages = colour ? [...new Set(printing)].sort((a, b) => a - b) : Array.from({ length: file.pages }, (_, i) => i);
  const [picked, setPicked] = useState<Set<number>>(
    () => new Set(colour ? (file.settings.colorRange ? parsePageRange(file.settings.colorRange, file.pages) : []) : printing)
  );
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [failed, setFailed] = useState(false);
  const [finding, setFinding] = useState<string | null>(null);
  const [found, setFound] = useState("");
  const [typed, setTyped] = useState("");
  const alive = useRef(true);

  const findColour = async (d: PDFDocumentProxy) => {
    const { pageHasColour } = await import("@/lib/pdf-view");
    const hits: number[] = [];
    for (const [i, p] of pages.entries()) {
      if (!alive.current) return;
      setFinding(`Looking for colour… ${i + 1} of ${pages.length}`);
      if (await pageHasColour(d, p).catch(() => false)) hits.push(p);
    }
    if (!alive.current) return;
    setFinding(null);
    setPicked(new Set(hits));
    setFound(
      hits.length === 0
        ? "No colour found in this file. B/W is enough."
        : hits.length === pages.length
          ? "Every page has some colour."
          : `Found colour on ${hits.length} of ${pages.length} pages. Tap to change.`
    );
  };

  useEffect(() => {
    alive.current = true;
    let opened: PDFDocumentProxy | null = null;
    (async () => {
      try {
        const { openPdf } = await import("@/lib/pdf-view");
        opened = await openPdf(file.bytes);
        if (!alive.current) return void opened.destroy();
        setDoc(opened);
        if (colour && !file.settings.colorRange) await findColour(opened);
      } catch (e) {
        console.error(e);
        if (alive.current) {
          setFailed(true);
          setFinding(null);
        }
      }
    })();
    return () => {
      alive.current = false;
      void opened?.destroy();
    };
    // the sheet is mounted fresh each time it opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggle = (p: number) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(p)) n.delete(p);
      else n.add(p);
      return n;
    });
  const quick = (test: (page: number) => boolean) => {
    setPicked(new Set(pages.filter((p) => test(p + 1))));
    setTyped("");
  };

  const chosen = pages.filter((p) => picked.has(p));
  const typedPages = typed.trim() ? parsePageRange(typed, file.pages) : null;
  const typedBad = !!typed.trim() && !typedPages;

  const save = () => {
    if (colour) {
      if (!chosen.length) onSave({ color: false, colorRange: "" });
      else if (chosen.length === pages.length) onSave({ color: true, colorRange: "" });
      else onSave({ color: false, colorRange: formatPages(chosen), duplex: false });
    } else {
      const range = chosen.length === file.pages ? "" : formatPages(chosen);
      // forget colour pages that are no longer printed
      const old = file.settings.colorRange ? (parsePageRange(file.settings.colorRange, file.pages) ?? []) : [];
      const keep = old.filter((p) => picked.has(p));
      const allColour = keep.length > 0 && keep.length === chosen.length;
      onSave({
        range,
        ...(old.length ? { colorRange: allColour ? "" : formatPages(keep), color: allColour } : {}),
        ...(chosen.length < 2 ? { duplex: false } : {}),
      });
    }
    onClose();
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={colour ? "Which pages in colour?" : "Which pages to print?"}
      footer={
        <button className="btn-primary w-full btn-lg" disabled={!!finding || typedBad || (!colour && !chosen.length)} onClick={save}>
          {colour
            ? chosen.length
              ? `${chosen.length} in colour, ${pages.length - chosen.length} in B/W`
              : "Print all in B/W"
            : chosen.length
              ? `Print ${chosen.length} page${chosen.length > 1 ? "s" : ""}`
              : "Pick at least one page"}
        </button>
      }
    >
      <div className="flex flex-wrap gap-1.5">
        {colour ? (
          <>
            {doc && (
              <button className="chip" disabled={!!finding} onClick={() => findColour(doc)}>
                <Palette size={15} className="mr-1.5" /> Find colour pages
              </button>
            )}
            <button className="chip" onClick={() => quick(() => false)}>
              Clear
            </button>
          </>
        ) : (
          <>
            <button className="chip" onClick={() => quick(() => true)}>
              All
            </button>
            <button className="chip" onClick={() => quick((p) => p % 2 === 1)}>
              Odd
            </button>
            <button className="chip" onClick={() => quick((p) => p % 2 === 0)}>
              Even
            </button>
            <button className="chip" onClick={() => quick(() => false)}>
              Clear
            </button>
          </>
        )}
      </div>
      <input
        className={`input h-10 mt-2 text-sm ${typedBad ? "border-danger" : ""}`}
        aria-label="Type page numbers"
        placeholder={`Or type them: 1-3, 5 (this file has ${file.pages})`}
        value={typed}
        onChange={(e) => {
          setTyped(e.target.value);
          const p = e.target.value.trim() ? parsePageRange(e.target.value, file.pages) : null;
          if (p) setPicked(new Set(p.filter((x) => pages.includes(x))));
        }}
      />
      {typedBad && <p className="mt-1 text-xs text-danger">Check the numbers. This file has {file.pages} pages.</p>}
      {(finding || found) && (
        <p className="mt-2 flex items-center gap-2 text-sm text-ink-2" role="status">
          {finding && <Loader2 size={15} className="animate-spin text-brand" />} {finding ?? found}
        </p>
      )}

      <div className="mt-3 grid grid-cols-3 sm:grid-cols-4 gap-2.5">
        {pages.map((p) => (
          <Thumb key={p} doc={doc} failed={failed} page={p} on={picked.has(p)} colour={colour} onClick={() => toggle(p)} />
        ))}
      </div>
    </Sheet>
  );
}

function Thumb({
  doc,
  failed,
  page,
  on,
  colour,
  onClick,
}: {
  doc: PDFDocumentProxy | null;
  failed: boolean;
  page: number;
  on: boolean;
  colour: boolean;
  onClick: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const [src, setSrc] = useState("");

  // draw a page only when it scrolls into view, so big files stay quick
  useEffect(() => {
    if (!doc || !ref.current) return;
    let live = true;
    let url = "";
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        import("@/lib/pdf-view")
          .then((m) => m.pageThumb(doc, page))
          .then((u) => {
            url = u;
            if (live) setSrc(u);
            else URL.revokeObjectURL(u);
          })
          .catch(() => {});
      },
      { rootMargin: "200px" }
    );
    io.observe(ref.current);
    return () => {
      live = false;
      io.disconnect();
      if (url) URL.revokeObjectURL(url);
    };
  }, [doc, page]);

  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      aria-pressed={on}
      aria-label={`Page ${page + 1}`}
      className={`relative aspect-[210/297] overflow-hidden rounded-lg border-2 bg-white transition ${
        on ? (colour ? "border-[#db2777]" : "border-brand") : colour ? "border-line" : "border-line opacity-45"
      }`}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" decoding="async" className={`size-full object-contain ${colour && !on ? "grayscale" : ""}`} />
      ) : (
        <span className="grid place-items-center size-full text-muted">{failed ? <span className="text-xl font-bold">{page + 1}</span> : <Loader2 size={18} className="animate-spin" />}</span>
      )}
      <span
        className={`absolute bottom-1 left-1 grid place-items-center h-6 min-w-6 px-1 rounded-md text-xs font-bold ${
          on ? (colour ? "bg-[#db2777] text-white" : "bg-brand text-white") : "bg-white/90 text-ink-2 border border-line"
        }`}
      >
        {page + 1}
      </span>
      {on && (
        <span className={`absolute top-1 right-1 grid place-items-center size-5 rounded-full text-white ${colour ? "bg-[#db2777]" : "bg-brand"}`}>
          <Check size={13} strokeWidth={3} />
        </span>
      )}
    </button>
  );
}
