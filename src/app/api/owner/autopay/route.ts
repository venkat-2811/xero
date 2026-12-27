import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { startAutopay, stopAutopay, syncShop } from "@/lib/autopay";
import { getPlanPeriods } from "@/lib/billing";
import { razorpayConfigured, razorpayKeyId } from "@/lib/razorpay";

export const maxDuration = 60;

async function myShop() {
  const sb = await supabaseServer();
  const { data } = await sb.from("shops").select("id,name,owner_name,phone,billing_starts_on").maybeSingle(); // RLS: the owner's own shop
  return data;
}
const sorry = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Set up autopay: returns what the payment window needs. */
export async function POST() {
  const shop = await myShop();
  if (!shop) return sorry("Shop not found", 404);
  if (!razorpayConfigured()) return sorry("Autopay isn't available right now.", 503);
  try {
    const r = await startAutopay(shop, await getPlanPeriods(shop.id));
    if ("error" in r) return sorry(r.error!, 409);
    const phone = shop.phone.replace(/\D/g, "").slice(-10);
    return NextResponse.json({ key: razorpayKeyId(), subscription_id: r.id, startsOn: r.startsOn, prefill: { name: shop.owner_name, contact: phone } });
  } catch (e) {
    console.error("autopay start failed", e);
    return sorry("Couldn't open autopay. Please try again in a minute.", 502);
  }
}

/** After approving, or when the billing page opens: check with Razorpay. */
export async function PUT() {
  const shop = await myShop();
  if (!shop) return sorry("Shop not found", 404);
  try {
    await syncShop(shop.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("autopay check failed", e);
    return sorry("Couldn't check autopay.", 502);
  }
}

/** Turn autopay off. */
export async function DELETE() {
  const shop = await myShop();
  if (!shop) return sorry("Shop not found", 404);
  try {
    await stopAutopay(shop.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("autopay stop failed", e);
    return sorry("Couldn't turn autopay off. Please try again, or call us.", 502);
  }
}
