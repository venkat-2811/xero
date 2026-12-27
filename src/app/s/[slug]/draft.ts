"use client";

import { MAX_FILE_MB } from "@/lib/config";
import { mapLimit } from "@/lib/parallel";
import { FriendlyError } from "@/lib/pdf-errors";
import { parsePageRange } from "@/lib/pricing";
import { uploadPdf } from "@/lib/upload";
import type { CartFile } from "./cart";

type Slot = { path: string; token: string };
export type ReadyDraft = { orderId: string; token: string; uploads: Slot[] };
export type SentDraft = ReadyDraft & { pages: number[] };

/** What was uploaded depends only on these. Copies, colour and paper can still change without uploading again. */
export const filesKey = (files: CartFile[]) =>
  files.map((f) => `${f.id}:${f.settings.perSide}:${f.settings.perSide > 1 ? f.settings.range : ""}`).join("|");

/**
 * Uploads start as soon as the customer taps Continue, while they type their name,
 * so "Place order" is usually instant. If they leave instead, the files are deleted.
 */
export class Draft {
  readonly key: string;
  readonly done: Promise<SentDraft>;
  private sent: number[];
  private size = 1;
  private stop = new AbortController();
  private order: ReadyDraft | null = null;
  private left = false;
  onProgress: (percent: number) => void = () => {};

  constructor(slug: string, files: CartFile[]) {
    this.key = filesKey(files);
    this.sent = files.map(() => 0);
    this.done = this.start(slug, files);
    this.done.catch(() => {}); // shown when the customer taps Place order
  }

  get percent() {
    return Math.min(100, Math.round((this.sent.reduce((a, b) => a + b, 0) / this.size) * 100));
  }

  private async start(slug: string, files: CartFile[]) {
    const [order, ready] = await Promise.all([
      postJson<ReadyDraft>("/api/orders/prepare", { slug, count: files.length }).then((o) => {
        this.order = o;
        if (this.left) this.discard();
        return o;
      }),
      this.layOut(files),
    ]);
    this.size = ready.reduce((a, b) => a + b.bytes.byteLength, 0) || 1;
    await mapLimit(files, 3, (f, i) =>
      uploadPdf(
        order.uploads[i],
        ready[i].bytes,
        f.name,
        (n) => {
          this.sent[i] = n;
          this.onProgress(this.percent);
        },
        this.stop.signal
      )
    );
    return { ...order, pages: ready.map((r) => r.pages) };
  }

  /** "2 or 4 pages per side" is laid out here, so the shop gets a file that's ready to print. Big scans are made smaller. */
  private async layOut(files: CartFile[]) {
    const out: { bytes: Uint8Array; pages: number }[] = [];
    const { shrinkPdf } = await import("@/lib/shrink");
    for (const f of files) {
      const n = f.settings.perSide;
      if (n === 1) {
        out.push({ bytes: await shrinkPdf(f.bytes), pages: f.pages });
        continue;
      }
      const { pagesPerSide } = await import("@/lib/pdf-client");
      const { bytes, pages } = await pagesPerSide(await shrinkPdf(f.bytes), parsePageRange(f.settings.range, f.pages) ?? [], n);
      if (bytes.byteLength > MAX_FILE_MB * 1024 * 1024) {
        throw new FriendlyError(`“${f.name}” gets too big with ${n} pages per side. Choose 1 (normal) for it.`);
      }
      out.push({ bytes, pages });
    }
    return out;
  }

  /** The order won't be placed with these files: stop uploading and delete what arrived. */
  discard() {
    this.left = true;
    this.stop.abort();
    if (!this.order) return;
    const body = JSON.stringify({ orderId: this.order.orderId, token: this.order.token });
    // sendBeacon still goes out while the page is closing
    if (!navigator.sendBeacon?.("/api/orders/discard", new Blob([body], { type: "application/json" }))) {
      void fetch("/api/orders/discard", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
    }
  }
}

export async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => {
    throw new FriendlyError("No internet connection. Please try again.");
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new FriendlyError(json.error || "Something went wrong. Please try again."), { status: res.status });
  return json as T;
}
