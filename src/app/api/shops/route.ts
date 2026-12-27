import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { onlineAvailable } from "@/lib/server-utils";

export const dynamic = "force-dynamic";

type Row = {
  upi_id: string | null;
  razorpay_account_id: string | null;
  accepts_remote: boolean;
  paused: boolean;
  bw: number | null;
  color: number | null;
  [k: string]: unknown;
};

export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").replace(/[^\p{L}\p{N} .'-]/gu, "").trim().slice(0, 60);
  const lat = parseFloat(url.searchParams.get("lat") ?? "");
  const lng = parseFloat(url.searchParams.get("lng") ?? "");
  const hasLoc = Number.isFinite(lat) && Number.isFinite(lng);

  const { data, error } = await supabaseAdmin().rpc("nearby_shops", {
    p_q: q || null,
    p_lat: hasLoc ? lat : null,
    p_lng: hasLoc ? lng : null,
  });
  if (error) return NextResponse.json({ error: "Couldn't load shops" }, { status: 500 });

  const shops = (data as Row[]).map(({ upi_id, razorpay_account_id, bw, color, ...s }) => ({
    ...s,
    // orders from home need a way to pay before coming: the shop's UPI, or online payment
    accepts_remote: s.accepts_remote && !s.paused && (!!upi_id || onlineAvailable({ upi_id, razorpay_account_id })),
    prices: { ...(bw == null ? {} : { bw: Number(bw) }), ...(color == null ? {} : { color: Number(color) }) },
  }));
  return NextResponse.json(
    { shops },
    // Kept for 15 seconds on Vercel's server nearest the customer, so a rush doesn't reach the database
    { headers: { "Cache-Control": "public, max-age=0, s-maxage=15, stale-while-revalidate=30" } }
  );
}
