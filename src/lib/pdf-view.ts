"use client";

// Showing PDF pages in the browser (page picker, colour finder, password-protected files).
// Loaded only when needed, because the PDF viewer is a big download.

import type { PDFDocumentProxy } from "pdfjs-dist";
import { PDFDocument } from "pdf-lib";
import { FriendlyError } from "./pdf-errors";

const WORKER = "/pdf.worker-4.10.38.min.mjs"; // copied from node_modules/pdfjs-dist, keep the versions equal

async function pdfjs() {
  const lib = await import("pdfjs-dist/legacy/build/pdf.mjs");
  lib.GlobalWorkerOptions.workerSrc = WORKER;
  return lib;
}

export async function openPdf(bytes: Uint8Array, password?: string): Promise<PDFDocumentProxy> {
  const lib = await pdfjs();
  // pdf.js takes ownership of the array it is given, so hand it a copy
  return lib.getDocument({ data: bytes.slice(), password, isEvalSupported: false }).promise;
}

export async function renderPage(doc: PDFDocumentProxy, index: number, width: number) {
  const page = await doc.getPage(index + 1);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: width / base.width });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  page.cleanup();
  return { canvas, ctx, widthPt: base.width, heightPt: base.height };
}

const toJpeg = (c: HTMLCanvasElement, q: number) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("encode failed"))), "image/jpeg", q));

export async function pageThumb(doc: PDFDocumentProxy, index: number, width = 180) {
  const { canvas } = await renderPage(doc, index, width);
  return URL.createObjectURL(await toJpeg(canvas, 0.75));
}

/** True when a noticeable part of the page is not black, white or grey. */
export async function pageHasColour(doc: PDFDocumentProxy, index: number) {
  const { canvas, ctx } = await renderPage(doc, index, 160);
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  let coloured = 0;
  for (let i = 0; i < data.length; i += 4) {
    const max = Math.max(data[i], data[i + 1], data[i + 2]);
    const min = Math.min(data[i], data[i + 1], data[i + 2]);
    if (max - min > 40) coloured++;
  }
  return coloured > (data.length / 4) * 0.002;
}

const MAX_LOCKED_PAGES = 40;

/**
 * Opens a password-protected PDF and makes a normal one from it, at print quality.
 * The password stays on the customer's phone. Returns null when the password is wrong or missing.
 */
export async function unlockPdf(bytes: Uint8Array, password: string) {
  let doc: PDFDocumentProxy;
  try {
    doc = await openPdf(bytes, password);
  } catch (e) {
    if ((e as Error)?.name === "PasswordException") return null;
    throw new FriendlyError("This PDF couldn't be read. Try saving it again as PDF.");
  }
  if (doc.numPages > MAX_LOCKED_PAGES) {
    throw new FriendlyError(`This locked PDF has ${doc.numPages} pages. Xero can unlock up to ${MAX_LOCKED_PAGES}; please remove its password first.`);
  }
  const out = await PDFDocument.create();
  for (let i = 0; i < doc.numPages; i++) {
    const { canvas, widthPt, heightPt } = await renderPage(doc, i, 1700); // about 200 dots per inch on A4
    const img = await out.embedJpg(new Uint8Array(await (await toJpeg(canvas, 0.88)).arrayBuffer()));
    out.addPage([widthPt, heightPt]).drawImage(img, { x: 0, y: 0, width: widthPt, height: heightPt });
  }
  void doc.destroy();
  return { bytes: await out.save(), pages: out.getPageCount() };
}
