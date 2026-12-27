"use client";

import { PDFArray, PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFStream } from "pdf-lib";

const MAX_SIDE = 3000; // about 250 dots per inch on A4: sharper than most shop printers show
const QUALITY = 0.8;
const TIME_LIMIT = 20_000;

/**
 * Makes scanned PDFs smaller before upload by re-saving their photos at print quality.
 * Text and drawings are never touched. If anything looks unusual, that picture (or the whole file) is left as it is.
 */
export async function shrinkPdf(bytes: Uint8Array): Promise<Uint8Array> {
  if (bytes.byteLength < 700 * 1024 || typeof createImageBitmap === "undefined") return bytes;
  try {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    const { context } = doc;
    const N = PDFName.of;
    const stopAt = Date.now() + TIME_LIMIT;
    let changed = 0;

    for (const [ref, obj] of context.enumerateIndirectObjects()) {
      if (Date.now() > stopAt) break;
      if (!(obj instanceof PDFRawStream) || obj.contents.byteLength < 150 * 1024) continue;
      const d = obj.dict;
      if (d.lookup(N("Subtype")) !== N("Image")) continue;
      const filter = d.lookup(N("Filter"));
      const only = filter instanceof PDFArray ? (filter.size() === 1 ? filter.lookup(0) : null) : filter;
      if (only !== N("DCTDecode")) continue; // photos only
      if (["Decode", "DecodeParms", "ImageMask", "Mask"].some((k) => d.has(N(k)))) continue;
      const bits = d.lookup(N("BitsPerComponent"));
      if (!(bits instanceof PDFNumber) || bits.asNumber() !== 8) continue;
      const cs = d.lookup(N("ColorSpace"));
      const plain = cs === N("DeviceRGB") || cs === N("DeviceGray");
      const profile = cs instanceof PDFArray && cs.lookup(0) === N("ICCBased") ? cs.lookup(1) : null;
      const channels = profile instanceof PDFStream ? profile.dict.lookup(N("N")) : null;
      const icc = channels instanceof PDFNumber && [1, 3].includes(channels.asNumber());
      if (!plain && !icc) continue; // printing-press colours (CMYK) would change

      const smaller = await reencode(obj.contents);
      if (!smaller || smaller.data.byteLength > obj.contents.byteLength * 0.8) continue;
      const nd = d.clone(context);
      nd.set(N("Filter"), N("DCTDecode"));
      nd.set(N("Width"), PDFNumber.of(smaller.w));
      nd.set(N("Height"), PDFNumber.of(smaller.h));
      if (!(icc && (channels as PDFNumber).asNumber() === 3)) nd.set(N("ColorSpace"), N("DeviceRGB"));
      context.assign(ref, PDFRawStream.of(nd, smaller.data));
      changed++;
    }
    if (!changed) return bytes;
    const out = await doc.save();
    return out.byteLength < bytes.byteLength * 0.9 ? out : bytes;
  } catch (e) {
    console.warn("kept the original file", e);
    return bytes;
  }
}

/**
 * Browsers turn a photo by its hidden "rotate me" tag (Exif), but PDF readers ignore that tag.
 * Without removing it, such a page would come out sideways. Returns null if the file looks odd.
 */
function withoutExif(jpeg: Uint8Array) {
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return null;
  const parts = [jpeg.subarray(0, 2)];
  let at = 2;
  while (at + 4 <= jpeg.length) {
    if (jpeg[at] !== 0xff) return null;
    const marker = jpeg[at + 1];
    if (marker === 0xff) {
      at++; // padding
      continue;
    }
    if (marker === 0xda) {
      parts.push(jpeg.subarray(at)); // the picture itself starts here
      const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
      let to = 0;
      for (const p of parts) {
        out.set(p, to);
        to += p.length;
      }
      return out;
    }
    const size = 2 + ((jpeg[at + 2] << 8) | jpeg[at + 3]);
    if (marker !== 0xe1) parts.push(jpeg.subarray(at, at + size)); // E1 = Exif
    at += size;
  }
  return null;
}

async function reencode(jpeg: Uint8Array) {
  // colours and rotation exactly as stored: the PDF already says how to show them
  const plain = withoutExif(jpeg);
  if (!plain) return null;
  const bmp = await createImageBitmap(new Blob([plain as BlobPart], { type: "image/jpeg" }), {
    colorSpaceConversion: "none",
  }).catch(() => null);
  if (!bmp) return null;
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", QUALITY));
  canvas.width = canvas.height = 0; // phones run out of canvas memory otherwise
  return blob && blob.type === "image/jpeg" ? { data: new Uint8Array(await blob.arrayBuffer()), w, h } : null;
}
