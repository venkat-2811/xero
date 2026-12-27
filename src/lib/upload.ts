"use client";

import { FriendlyError } from "./pdf-errors";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Sends one PDF straight to private storage (it never passes through our server). Retries weak connections. */
export async function uploadPdf(slot: { path: string; token: string }, bytes: Uint8Array, name: string, onBytes: (sent: number) => void, signal: AbortSignal) {
  const url = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/upload/sign/jobs/${slot.path}?token=${encodeURIComponent(slot.token)}`;
  const body = new Blob([bytes as BlobPart], { type: "application/pdf" });
  for (let attempt = 1; ; attempt++) {
    const status = await put(url, body, onBytes, signal);
    // 409: an earlier try had arrived, only its answer got lost
    if ((status.code >= 200 && status.code < 300) || (attempt > 1 && (status.code === 409 || /duplicate|already exists/i.test(status.text)))) {
      onBytes(bytes.byteLength);
      return;
    }
    if (signal.aborted) throw new FriendlyError("Upload stopped.");
    const worthRetrying = status.code === 0 || status.code === 429 || status.code >= 500;
    if (attempt >= 4 || !worthRetrying) throw new FriendlyError(`Upload failed for “${name}”. Check your internet and try again.`);
    onBytes(0);
    await wait(600 * 2 ** (attempt - 1) + Math.random() * 400);
  }
}

function put(url: string, body: Blob, onBytes: (sent: number) => void, signal: AbortSignal) {
  return new Promise<{ code: number; text: string }>((resolve) => {
    const x = new XMLHttpRequest(); // fetch can't report upload progress
    const stop = () => x.abort();
    signal.addEventListener("abort", stop);
    x.open("PUT", url);
    x.setRequestHeader("content-type", "application/pdf");
    x.setRequestHeader("cache-control", "max-age=3600");
    x.setRequestHeader("x-upsert", "false");
    x.setRequestHeader("apikey", process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
    x.upload.onprogress = (e) => onBytes(e.loaded);
    x.onloadend = () => {
      signal.removeEventListener("abort", stop);
      resolve({ code: x.status, text: x.status >= 400 ? x.responseText : "" });
    };
    x.send(body);
  });
}
