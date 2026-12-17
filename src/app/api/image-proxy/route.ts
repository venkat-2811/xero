import { lookup } from "dns/promises";
import { isIP } from "net";

// Fetches an image the customer picked from the web so it can be turned into a PDF in their browser.
// Guards against being used to reach private networks, and only ever returns images.

const MAX = 12 * 1024 * 1024;

function privateIp(ip: string) {
  if (ip.includes(":")) {
    const v = ip.toLowerCase();
    return v === "::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v.startsWith("::ffff:");
  }
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
  );
}

async function safeUrl(raw: string) {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (!["http:", "https:"].includes(u.protocol) || u.username || u.password) return null;
  const host = u.hostname.replace(/^\[|\]$/g, "");
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  if (!addrs.length || addrs.some((a) => privateIp(a.address))) return null;
  return u;
}

export async function GET(req: Request) {
  let target = await safeUrl(new URL(req.url).searchParams.get("url") ?? "");
  for (let hop = 0; hop < 4 && target; hop++) {
    const res = await fetch(target, {
      redirect: "manual",
      headers: { "User-Agent": "Mozilla/5.0 (Xero print app)", Accept: "image/*" },
      signal: AbortSignal.timeout(10000),
    }).catch(() => null);
    if (!res) break;
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      target = await safeUrl(new URL(res.headers.get("location")!, target).toString());
      continue;
    }
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !type.startsWith("image/")) break;
    if (Number(res.headers.get("content-length") ?? 0) > MAX) break;
    const buf = await res.arrayBuffer();
    if (buf.byteLength > MAX) break;
    return new Response(buf, { headers: { "Content-Type": type, "Cache-Control": "private, max-age=600" } });
  }
  return Response.json({ error: "That link isn't an image we can fetch." }, { status: 422 });
}
