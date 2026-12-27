"use client";

// Everything a customer adds is turned into a PDF in their own browser before upload,
// so the shop always receives one predictable, print-ready format.

import {
  PDFDocument,
  degrees,
  fill,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  rgb,
  setFillingGrayscaleColor,
  setGraphicsState,
  type PDFPage,
} from "pdf-lib";

const A4: [number, number] = [595.28, 841.89]; // points
const MM = 72 / 25.4;

export class FriendlyError extends Error {}
/** Password-protected PDF, e.g. e-Aadhaar or a bank statement. */
export class LockedPdfError extends Error {}

export async function readPdf(file: Blob): Promise<{ bytes: Uint8Array; pages: number }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  try {
    const doc = await PDFDocument.load(bytes);
    return { bytes, pages: doc.getPageCount() };
  } catch (e) {
    const msg = String((e as Error)?.message || e);
    if (/encrypt/i.test(msg)) {
      throw new LockedPdfError("This PDF has a password.");
    }
    throw new FriendlyError("This PDF couldn't be read. Try saving it again as PDF.");
  }
}

async function loadBitmap(blob: Blob) {
  try {
    return await createImageBitmap(blob, { imageOrientation: "from-image" });
  } catch {
    // Fallback for formats createImageBitmap can't decode directly
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return await createImageBitmap(img);
    } catch {
      throw new FriendlyError("This image format isn't supported. Try a JPG or PNG.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

/** Any image → JPEG bytes (handles rotation, webp, transparency). */
export async function imageToJpeg(blob: Blob, maxDim = 2600) {
  const bmp = await loadBitmap(blob);
  const scale = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale);
  const h = Math.round(bmp.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  const out: Blob = await new Promise((res, rej) =>
    canvas.toBlob((b) => (b ? res(b) : rej(new Error("encode failed"))), "image/jpeg", 0.9)
  );
  return { bytes: new Uint8Array(await out.arrayBuffer()), w, h };
}

/** Each image becomes one A4 page (landscape if the image is wide), fitted with a small margin. */
export async function imagesToPdf(blobs: Blob[]) {
  const doc = await PDFDocument.create();
  for (const b of blobs) {
    const { bytes, w, h } = await imageToJpeg(b);
    const img = await doc.embedJpg(bytes);
    const landscape = w > h * 1.05;
    const [pw, ph] = landscape ? [A4[1], A4[0]] : A4;
    const page = doc.addPage([pw, ph]);
    const m = 18;
    const s = Math.min((pw - 2 * m) / w, (ph - 2 * m) / h);
    page.drawImage(img, { x: (pw - w * s) / 2, y: (ph - h * s) / 2, width: w * s, height: h * s });
  }
  const out = await doc.save();
  return { bytes: out, pages: doc.getPageCount() };
}

/**
 * Typed text → A4 pages. Drawn on a canvas so every script works (Telugu, Hindi, Urdu, emoji),
 * which plain PDF fonts can't do.
 */
export async function textToPdf(text: string, fontPt = 12, bold = false) {
  const DPI = 150;
  const W = Math.round((210 / 25.4) * DPI);
  const H = Math.round((297 / 25.4) * DPI);
  const margin = Math.round((18 / 25.4) * DPI);
  const px = (fontPt * DPI) / 72;
  const lineH = px * 1.45;
  const font = `${bold ? "600 " : ""}${px}px "Noto Sans", "Noto Sans Telugu", "Noto Sans Devanagari", Inter, system-ui, sans-serif`;

  const measure = document.createElement("canvas").getContext("2d")!;
  measure.font = font;
  const maxW = W - 2 * margin;

  const lines: string[] = [];
  for (const para of text.replace(/\r/g, "").split("\n")) {
    if (!para.trim()) {
      lines.push("");
      continue;
    }
    let line = "";
    for (const word of para.split(/(\s+)/)) {
      const tryLine = line + word;
      if (measure.measureText(tryLine).width <= maxW) {
        line = tryLine;
        continue;
      }
      if (line.trim()) lines.push(line.trimEnd());
      // very long word: hard-break by characters
      let w = word.trimStart();
      while (measure.measureText(w).width > maxW) {
        let i = w.length;
        while (i > 1 && measure.measureText(w.slice(0, i)).width > maxW) i--;
        lines.push(w.slice(0, i));
        w = w.slice(i);
      }
      line = w;
    }
    lines.push(line.trimEnd());
  }

  const perPage = Math.max(1, Math.floor((H - 2 * margin) / lineH));
  const doc = await PDFDocument.create();
  for (let start = 0; start < Math.max(lines.length, 1); start += perPage) {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#000";
    ctx.font = font;
    ctx.textBaseline = "top";
    lines.slice(start, start + perPage).forEach((l, i) => ctx.fillText(l, margin, margin + i * lineH));
    const png: Blob = await new Promise((res) => c.toBlob((b) => res(b!), "image/png"));
    const img = await doc.embedPng(new Uint8Array(await png.arrayBuffer()));
    const page = doc.addPage(A4);
    page.drawImage(img, { x: 0, y: 0, width: A4[0], height: A4[1] });
  }
  const out = await doc.save();
  return { bytes: out, pages: doc.getPageCount() };
}

/** Aadhaar / PAN / any ID: front and back at real card size on one A4 sheet, with cut guides. */
export async function idCardToPdf(front: Blob, back: Blob | null) {
  const doc = await PDFDocument.create();
  const page = doc.addPage(A4);
  const cw = 85.6 * MM;
  const ch = 54 * MM;
  const x = (A4[0] - cw) / 2;
  let top = A4[1] - 60;

  for (const b of [front, back]) {
    if (!b) continue;
    const { bytes, w, h } = await imageToJpeg(b, 1800);
    const img = await doc.embedJpg(bytes);
    // rotate portrait photos of a card so they lie flat
    const portrait = h > w;
    const iw = portrait ? h : w;
    const ih = portrait ? w : h;
    const s = Math.min(cw / iw, ch / ih);
    const dw = iw * s;
    const dh = ih * s;
    const y = top - ch;
    const cx = x + (cw - dw) / 2;
    const cy = y + (ch - dh) / 2;
    if (portrait) {
      // pdf-lib rotates around the bottom-left corner
      page.drawImage(img, { x: cx + dw, y: cy, width: dh, height: dw, rotate: degrees(90) });
    } else {
      page.drawImage(img, { x: cx, y: cy, width: dw, height: dh });
    }
    top = y - 28;
  }
  const out = await doc.save();
  return { bytes: out, pages: 1 };
}

/**
 * Puts 2 or 4 pages on each side of paper (notes, slides). Only the chosen pages are used, in order.
 * Portrait pages: 2 → side by side on a landscape sheet. Landscape slides: 2 → stacked on a portrait sheet.
 */
export async function pagesPerSide(bytes: Uint8Array, pages: number[], n: 2 | 4) {
  const src = await PDFDocument.load(bytes);
  const out = await PDFDocument.create();
  const size = (i: number) => {
    const p = src.getPage(i);
    const box = p.getCropBox();
    const turn = (((p.getRotation().angle % 360) + 360) % 360) as 0 | 90 | 180 | 270;
    const flat = turn % 180 === 0;
    return { p, box, turn, w: flat ? box.width : box.height, h: flat ? box.height : box.width };
  };
  const first = size(pages[0]);
  const wide = first.w > first.h;
  const landscapeSheet = n === 2 ? !wide : wide;
  const [W, H] = landscapeSheet ? [A4[1], A4[0]] : A4;
  const cols = n === 4 ? 2 : landscapeSheet ? 2 : 1;
  const rows = n / cols;
  const margin = 16;
  const gap = 10;
  const cw = (W - 2 * margin - (cols - 1) * gap) / cols;
  const ch = (H - 2 * margin - (rows - 1) * gap) / rows;

  for (let s = 0; s < pages.length; s += n) {
    const sheet = out.addPage([W, H]);
    for (let k = 0; k < n && s + k < pages.length; k++) {
      const { p, box, turn, w, h } = size(pages[s + k]);
      const scale = Math.min(cw / w, ch / h);
      const dw = w * scale;
      const dh = h * scale;
      const x = margin + (k % cols) * (cw + gap) + (cw - dw) / 2;
      const y = H - margin - Math.floor(k / cols) * (ch + gap) - ch + (ch - dh) / 2;
      sheet.drawRectangle({ x, y, width: dw, height: dh, borderColor: rgb(0.8, 0.8, 0.8), borderWidth: 0.5 });
      let embedded;
      try {
        embedded = await out.embedPage(p, { left: box.x, bottom: box.y, right: box.x + box.width, top: box.y + box.height });
      } catch {
        continue; // a completely blank page has nothing to embed
      }
      // /Rotate is clockwise; pdf-lib turns anticlockwise around the bottom-left corner
      const at = { 0: [x, y], 90: [x, y + dh], 180: [x + dw, y + dh], 270: [x + dw, y] }[turn];
      sheet.drawPage(embedded, { x: at[0], y: at[1], xScale: scale, yScale: scale, rotate: degrees(-turn) });
    }
  }
  const saved = await out.save();
  return { bytes: saved, pages: out.getPageCount() };
}

/* ------------------------------------------------------------------ */
/* Shop owner side: build one print-ready PDF for a batch and print it */
/* ------------------------------------------------------------------ */

export type PrintPart = {
  bytes: ArrayBuffer;
  pages: number[];
  copies: number;
  duplex: boolean;
  /** Pages to print in grey even though the job goes to a colour printer. */
  grey?: Set<number>;
};

/** Lays a white sheet in "saturation" mode over the page: the colour goes, text stays sharp. */
function makeGrey(p: PDFPage) {
  const { context } = p.doc;
  const gs = p.node.newExtGState("XeroGrey", context.obj({ Type: "ExtGState", BM: "Saturation", ca: 1 }));
  const box = p.getMediaBox();
  p.pushOperators(pushGraphicsState(), setGraphicsState(gs), setFillingGrayscaleColor(1), rectangle(box.x, box.y, box.width, box.height), fill(), popGraphicsState());
}

export async function buildPrintPdf(parts: PrintPart[]) {
  const out = await PDFDocument.create();
  for (const part of parts) {
    const src = await PDFDocument.load(part.bytes);
    for (let c = 0; c < part.copies; c++) {
      const copied = await out.copyPages(src, part.pages);
      copied.forEach((p, i) => {
        out.addPage(p);
        if (part.grey?.has(part.pages[i])) {
          makeGrey(p);
        }
      });
      // keep each copy (and each file) starting on a fresh sheet when printing double-sided
      if (part.duplex && copied.length % 2 === 1) {
        const last = copied[copied.length - 1];
        out.addPage([last.getWidth(), last.getHeight()]);
      }
    }
  }
  return out.save();
}

export function printPdfBytes(bytes: Uint8Array) {
  const blob = new Blob([bytes as BlobPart], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0";
  frame.src = url;
  frame.onload = () => {
    setTimeout(() => {
      try {
        frame.contentWindow?.focus();
        frame.contentWindow?.print();
      } catch {
        window.open(url, "_blank");
      }
    }, 300);
  };
  document.body.appendChild(frame);
  setTimeout(() => {
    frame.remove();
    URL.revokeObjectURL(url);
  }, 10 * 60 * 1000);
}
