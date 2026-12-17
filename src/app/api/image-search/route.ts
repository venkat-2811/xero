import { NextResponse } from "next/server";

// Free, openly-licensed image search (Openverse). No API key needed.
export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 80);
  if (!q) return NextResponse.json({ results: [] });
  try {
    const res = await fetch(
      `https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page_size=30&mature=false`,
      { headers: { "User-Agent": "Xero/1.0 (print shop app)" }, next: { revalidate: 3600 } }
    );
    if (!res.ok) throw new Error(String(res.status));
    const json = await res.json();
    const results = (json.results ?? []).map((r: Record<string, unknown>) => ({
      id: r.id,
      title: r.title,
      thumb: r.thumbnail,
      url: r.url,
      width: r.width,
      height: r.height,
      creator: r.creator,
      license: r.license,
    }));
    return NextResponse.json({ results });
  } catch {
    return NextResponse.json({ error: "Image search is busy. Try again or paste an image." }, { status: 502 });
  }
}
