import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { PUBLIC_SHOP_COLS, getQueueCounts } from "@/lib/data";
import { onlineAvailable } from "@/lib/server-utils";
import { distanceKm } from "@/lib/geo";
import type { PublicShop } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").replace(/[^\p{L}\p{N} .'-]/gu, "").trim().slice(0, 60);
  const lat = parseFloat(url.searchParams.get("lat") ?? "");
  const lng = parseFloat(url.searchParams.get("lng") ?? "");
  const hasLoc = Number.isFinite(lat) && Number.isFinite(lng);

  const db = supabaseAdmin();
  let query = db.from("shops").select(PUBLIC_SHOP_COLS).limit(300);
  if (q) query = query.or(`name.ilike.%${q}%,area.ilike.%${q}%,address.ilike.%${q}%,city.ilike.%${q}%`);
  const { data, error } = await query;
  if (error) return NextResponse.json({ error: "Couldn't load shops" }, { status: 500 });

  let shops = (data as PublicShop[]).map((s) => ({
    ...s,
    distance_km: hasLoc && s.lat != null && s.lng != null ? distanceKm(lat, lng, s.lat, s.lng) : null,
  }));
  shops.sort((a, b) => {
    if (a.is_open !== b.is_open) return a.is_open ? -1 : 1;
    if (a.distance_km != null && b.distance_km != null) return a.distance_km - b.distance_km;
    if (a.distance_km != null) return -1;
    if (b.distance_km != null) return 1;
    return a.name.localeCompare(b.name);
  });
  shops = shops.slice(0, 50);

  const ids = shops.map((s) => s.id);
  const [prices, queues, pay] = await Promise.all([
    ids.length
      ? db
          .from("services")
          .select("shop_id,key,price")
          .in("shop_id", ids)
          .in("key", ["print_bw", "print_color"])
          .eq("is_active", true)
      : Promise.resolve({ data: [] as { shop_id: string; key: string; price: number }[] }),
    getQueueCounts(ids),
    ids.length
      ? db.from("shops").select("id,razorpay_account_id,upi_id").in("id", ids)
      : Promise.resolve({ data: [] as { id: string; razorpay_account_id: string | null; upi_id: string | null }[] }),
  ]);
  // orders from home need a way to pay before coming: the shop's UPI, or online payment
  const canPayAhead = new Set((pay.data ?? []).filter((p) => !!p.upi_id || onlineAvailable(p)).map((p) => p.id));
  const { data: overdue } = ids.length
    ? await db.from("invoices").select("shop_id").in("shop_id", ids).eq("status", "open").lt("due_at", new Date().toISOString())
    : { data: [] as { shop_id: string }[] };
  const paused = new Set((overdue ?? []).map((o) => o.shop_id));
  const priceMap: Record<string, { bw?: number; color?: number }> = {};
  for (const p of prices.data ?? []) {
    priceMap[p.shop_id] ??= {};
    priceMap[p.shop_id][p.key === "print_bw" ? "bw" : "color"] = Number(p.price);
  }

  return NextResponse.json({
    shops: shops.map((s) => ({
      id: s.id,
      slug: s.slug,
      name: s.name,
      area: s.area,
      address: s.address,
      city: s.city,
      lat: s.lat,
      lng: s.lng,
      is_open: s.is_open,
      accepts_remote: s.accepts_remote && canPayAhead.has(s.id) && !paused.has(s.id),
      paused: paused.has(s.id),
      hours: s.hours,
      distance_km: s.distance_km,
      prices: priceMap[s.id] ?? {},
      in_queue: queues[s.id] ?? 0,
    })),
  });
}
