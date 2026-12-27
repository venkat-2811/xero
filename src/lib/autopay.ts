import "server-only";
import { supabaseAdmin } from "./supabase/admin";
import {
  cancelSubscription,
  createSubscription,
  fetchPlan,
  fetchSubscription,
  fetchSubscriptionInvoices,
  type RzpSubscription,
} from "./razorpay";
import { MONTHLY_PLAN_PRICE } from "./config";
import { addDays, istDate, istStart, type PlanPeriod } from "./billing-shared";
import { round2 } from "./pricing";

/** Still able to charge the shop, now or later. */
const LIVE = ["created", "authenticated", "active", "pending", "halted", "paused"];
/** The owner has approved it. */
const APPROVED = ["authenticated", "active", "pending"];

export type SubRow = { id: string; shop_id: string; status: string; starts_on: string; paid_count: number; ending: boolean; created_at: string };

/** The ₹/month plan made in the Razorpay dashboard. Found through the first subscription made from it. */
const TEMPLATE_SUBSCRIPTION = "sub_UH3DaTZIXE8yb9";
let planId: string | null = null;
async function monthlyPlanId() {
  if (planId) return planId;
  const id = process.env.RAZORPAY_PLAN_ID || (await fetchSubscription(TEMPLATE_SUBSCRIPTION)).plan_id;
  const plan = await fetchPlan(id);
  // never sign a shop up for a different amount than the site shows
  if (plan.period !== "monthly" || plan.interval !== 1 || plan.item.currency !== "INR" || plan.item.amount !== MONTHLY_PLAN_PRICE * 100) {
    throw new Error(`Razorpay plan ${id} is not ₹${MONTHLY_PLAN_PRICE} a month`);
  }
  return (planId = id);
}

async function liveRows(shopId?: string) {
  let q = supabaseAdmin().from("subscriptions").select("*").in("status", LIVE).order("created_at", { ascending: false });
  if (shopId) q = q.eq("shop_id", shopId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as SubRow[];
}

/** Last day already paid for by autopay, or null. */
export async function paidUntil(shopId: string) {
  const { data } = await supabaseAdmin()
    .from("invoices")
    .select("period_end")
    .eq("shop_id", shopId)
    .eq("status", "paid")
    .not("razorpay_subscription_id", "is", null)
    .order("period_end", { ascending: false })
    .limit(1);
  return (data?.[0]?.period_end as string | undefined) ?? null;
}

/** Brings one subscription up to date with Razorpay and records new charges as paid bills. */
export async function syncSubscription(row: SubRow) {
  const db = supabaseAdmin();
  let sub = await fetchSubscription(row.id);
  if (sub.paid_count > 0) {
    const { items } = await fetchSubscriptionInvoices(row.id);
    const paid = items.filter((i) => i.status === "paid" && i.payment_id && i.billing_start && i.billing_end);
    const { data: known } = await db.from("invoices").select("razorpay_payment_id").eq("razorpay_subscription_id", row.id);
    const have = new Set((known ?? []).map((k) => k.razorpay_payment_id));
    for (const i of paid) {
      if (have.has(i.payment_id)) continue;
      const start = istDate(new Date(i.billing_start! * 1000));
      const { error } = await db.from("invoices").insert({
        shop_id: row.shop_id,
        plan: "monthly",
        period_start: start,
        // the next month starts on billing_end, so this one's last day is the day before
        period_end: addDays(istDate(new Date(i.billing_end! * 1000)), -1),
        fee: round2(i.amount / 100),
        amount: round2(i.amount / 100),
        status: "paid",
        paid_at: new Date((i.paid_at ?? i.billing_start!) * 1000).toISOString(),
        razorpay_payment_id: i.payment_id,
        razorpay_subscription_id: row.id,
        note: "Paid by autopay",
      });
      if (error && error.code !== "23505") throw new Error(error.message);
    }
  }
  // Every retry failed. Close it, so an old charge can't go through after we've billed those days another way.
  if (sub.status === "halted") sub = await cancelSubscription(row.id, false);
  const { error } = await db
    .from("subscriptions")
    .update({
      status: sub.status,
      paid_count: sub.paid_count,
      next_charge: sub.charge_at ? new Date(sub.charge_at * 1000).toISOString() : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", row.id);
  if (error) throw new Error(error.message);
  return { ...row, status: sub.status, paid_count: sub.paid_count };
}

export async function syncById(id: string) {
  const { data } = await supabaseAdmin().from("subscriptions").select("*").eq("id", id).maybeSingle();
  if (data) await syncSubscription(data as SubRow); // the Razorpay account is shared: ignore what isn't ours
}

export async function syncShop(shopId: string) {
  const out: SubRow[] = [];
  for (const row of await liveRows(shopId)) out.push(await syncSubscription(row));
  return out;
}

export { liveRows as liveSubscriptions };

/**
 * A subscription for the owner to approve. The first charge is on the first day the shop owes anything:
 * after the free week, after the monthly plan starts, and after any month already paid.
 */
export async function startAutopay(shop: { id: string; name: string; billing_starts_on: string }, periods: PlanPeriod[]) {
  const today = istDate();
  const monthlyFrom = [...periods].sort((a, b) => (a.starts_on < b.starts_on ? 1 : -1))[0];
  if (monthlyFrom?.plan !== "monthly") return { error: "Choose the monthly plan first." };

  const rows = await syncShop(shop.id);
  if (rows.some((r) => APPROVED.includes(r.status) && !r.ending)) return { error: "Autopay is already on." };

  const until = await paidUntil(shop.id);
  const startsOn = [today, shop.billing_starts_on, monthlyFrom.starts_on, until ? addDays(until, 1) : today].sort().at(-1)!;

  // an unapproved one from a moment ago can be opened again
  const again = rows.find((r) => r.status === "created" && r.starts_on === startsOn && Date.now() - Date.parse(r.created_at) < 6 * 3600_000);
  if (again) return { id: again.id, startsOn };
  // older unapproved ones must not be approved later by accident
  for (const r of rows.filter((x) => x.status === "created")) {
    await cancelSubscription(r.id, false).then(() => syncSubscription(r)).catch(console.error);
  }

  const sub = await createSubscription({
    planId: await monthlyPlanId(),
    startAt: startsOn > today ? Math.floor(Date.parse(istStart(startsOn)) / 1000) + 9 * 3600 : null, // 9 AM, not midnight
    shopId: shop.id,
    shopName: shop.name,
  });
  const { error } = await supabaseAdmin().from("subscriptions").insert({ id: sub.id, shop_id: shop.id, status: sub.status, starts_on: startsOn });
  if (error) {
    await cancelSubscription(sub.id, false).catch(console.error);
    throw new Error(error.message);
  }
  return { id: sub.id, startsOn };
}

/** Stops future charges. A month already paid keeps running to its end. Throws if Razorpay couldn't stop it. */
export async function stopAutopay(shopId: string) {
  for (const row of await syncShop(shopId)) {
    if (!LIVE.includes(row.status) || row.ending) continue;
    const running = row.status === "active" && row.paid_count > 0;
    let sub: RzpSubscription;
    try {
      sub = await cancelSubscription(row.id, running);
    } catch (e) {
      if (row.status === "created") continue; // never approved, so it can't charge anyone
      throw e;
    }
    await supabaseAdmin().from("subscriptions").update({ status: sub.status, ending: running, updated_at: new Date().toISOString() }).eq("id", row.id);
  }
}
