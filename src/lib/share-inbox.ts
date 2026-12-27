"use client";

// Files shared to Xero from WhatsApp (or any app) wait here, on the phone, until they're added to an order.
// public/sw.js puts them in; the order page takes them out.

const CACHE = "xero-shared";
const MAX_AGE = 60 * 60 * 1000;

export async function sharedFiles(): Promise<File[]> {
  if (typeof caches === "undefined") return [];
  try {
    const cache = await caches.open(CACHE);
    const out: File[] = [];
    for (const req of await cache.keys()) {
      const res = await cache.match(req);
      if (!res) continue;
      const at = Number(res.headers.get("x-at"));
      if (!(Date.now() - at < MAX_AGE)) {
        await cache.delete(req);
        continue;
      }
      const name = decodeURIComponent(res.headers.get("x-name") || "file");
      out.push(new File([await res.blob()], name, { type: res.headers.get("content-type") || "" }));
    }
    return out;
  } catch {
    return [];
  }
}

export async function clearSharedFiles() {
  try {
    await caches.delete(CACHE);
  } catch {}
}

/* ---- the shop this phone used last ---- */

export type LastShop = { slug: string; name: string; qr: boolean; at: number };

export function rememberShop(s: Omit<LastShop, "at">) {
  try {
    localStorage.setItem("xero_last_shop", JSON.stringify({ ...s, at: Date.now() }));
  } catch {}
}

export function lastShop(): (LastShop & { href: string }) | null {
  try {
    const s = JSON.parse(localStorage.getItem("xero_last_shop") || "null") as LastShop | null;
    if (!s?.slug || !/^[a-z0-9-]{3,48}$/.test(s.slug)) return null;
    // still "at the shop" only for a short while after scanning its QR
    const atShop = s.qr && Date.now() - s.at < 2 * 60 * 60 * 1000;
    return { ...s, href: `/s/${s.slug}${atShop ? "?src=qr" : ""}` };
  } catch {
    return null;
  }
}
