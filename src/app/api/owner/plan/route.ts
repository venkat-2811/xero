import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { paidUntil, stopAutopay } from "@/lib/autopay";
import { addDays } from "@/lib/billing-shared";
import { firstOfNextMonth, getPlanPeriods, istDate, planOn } from "@/lib/billing";

// Switch between 5% per order and ₹1,999/month.
// Shops on the free plan, or with no printed orders yet, switch immediately; everyone else from the 1st of next month.
export async function POST(req: Request) {
  const { plan } = await req.json().catch(() => ({}));
  if (plan !== "commission" && plan !== "monthly") return NextResponse.json({ error: "Unknown plan" }, { status: 400 });

  const sb = await supabaseServer();
  const { data: shop } = await sb.from("shops").select("id,billing_starts_on").maybeSingle(); // RLS: the owner's own shop
  if (!shop) return NextResponse.json({ error: "Shop not found" }, { status: 404 });

  const db = supabaseAdmin();
  const today = istDate();
  const periods = await getPlanPeriods(shop.id);
  const current = planOn(periods, today);

  // Leaving the monthly plan: stop autopay before anything else, or the shop would keep being charged
  let paid: string | null = null;
  if (plan === "commission") {
    try {
      await stopAutopay(shop.id);
      paid = await paidUntil(shop.id);
    } catch (e) {
      console.error(e);
      return NextResponse.json({ error: "Couldn't turn off autopay, so your plan is unchanged. Please try again." }, { status: 502 });
    }
  }

  // forget any switch that was waiting for next month
  await db.from("plan_periods").delete().eq("shop_id", shop.id).gt("starts_on", today);
  if (plan === current) return NextResponse.json({ ok: true, plan, startsOn: null });

  const { count } = await db
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("shop_id", shop.id)
    .not("billable_at", "is", null);
  const onFree = shop.billing_starts_on > today;
  // first choice ever ("I'll choose after the trial"): starts today
  const usual = current && count && !onFree ? firstOfNextMonth(today) : today;
  const startsOn = paid && paid >= today ? addDays(paid, 1) : usual; // a month paid by autopay is used up first

  const { error } = await db.from("plan_periods").upsert({ shop_id: shop.id, plan, starts_on: startsOn }, { onConflict: "shop_id,starts_on" });
  if (error) return NextResponse.json({ error: "Couldn't save your plan. Please try again." }, { status: 500 });
  return NextResponse.json({ ok: true, plan, startsOn });
}
