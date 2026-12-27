import "server-only";
import { supabaseAdmin } from "./supabase/admin";
import { createPaymentLink, fetchPaymentLink, razorpayConfigured } from "./razorpay";
import { BILL_GRACE_DAYS, MIN_BILL_AMOUNT, MONTHLY_PLAN_PRICE, type Plan } from "./config";
import { round2 } from "./pricing";
import { liveSubscriptions, syncSubscription } from "./autopay";
import { fetchAll, mapLimit } from "./parallel";

import {
  addDays,
  firstOfMonth,
  invoiceLabel,
  istDate,
  istStart,
  lastOfMonth,
  mondayOf,
  planOn,
  type PlanPeriod,
} from "./billing-shared";

export { firstOfNextMonth, istDate, planOn, invoiceLabel } from "./billing-shared";

export async function getPlanPeriods(shopId: string) {
  const { data } = await supabaseAdmin().from("plan_periods").select("shop_id,plan,starts_on").eq("shop_id", shopId);
  return (data ?? []) as PlanPeriod[];
}

/* ---------------- bills ---------------- */

type ShopRow = { id: string; name: string; owner_name: string; phone: string; billing_starts_on: string };

/** Creates the bills for the week and month that just ended. Safe to run every day. */
export async function generateBills(today = istDate()) {
  const db = supabaseAdmin();
  const weekStart = addDays(mondayOf(today), -7);
  const weekEnd = addDays(weekStart, 6);
  const monthStart = firstOfMonth(addDays(firstOfMonth(today), -1));
  const monthEnd = lastOfMonth(monthStart);

  // Autopay first: what it already paid for must not be billed again
  const unsure = new Set<string>(); // shops whose autopay is retrying, or couldn't be checked: bill them on a later day
  await mapLimit(await liveSubscriptions(), 5, async (row) => {
    try {
      const now = await syncSubscription(row);
      if (now.status === "pending") unsure.add(row.shop_id);
    } catch (e) {
      console.error("autopay check failed", e);
      if (row.status !== "created") unsure.add(row.shop_id);
    }
  });

  // Everything for all shops is read once, up front. Nothing below asks the database per shop unless there is a bill to make.
  const [shops, periods, orders, existing, carried, autopaid] = await Promise.all([
    fetchAll<ShopRow>((a, b) => db.from("shops").select("id,name,owner_name,phone,billing_starts_on").order("id").range(a, b)),
    fetchAll<PlanPeriod>((a, b) => db.from("plan_periods").select("shop_id,plan,starts_on").order("shop_id").order("starts_on").range(a, b)),
    // orders printed / handed over last week that carry a fee
    fetchAll<BilledOrder>((a, b) =>
      db
        .from("orders")
        .select("id,shop_id,total,commission,payment_status,billable_at")
        .gte("billable_at", istStart(weekStart))
        .lt("billable_at", istStart(addDays(weekEnd, 1)))
        .neq("payment_method", "online") // online orders: Xero's share was already deducted at payment
        .gt("commission", 0) // orders placed on the free plan carry no fee
        .order("id")
        .range(a, b)
    ),
    fetchAll<{ shop_id: string; plan: Plan; period_start: string }>((a, b) =>
      db.from("invoices").select("id,shop_id,plan,period_start").in("period_start", [weekStart, monthStart]).order("id").range(a, b)
    ),
    fetchAll<Carried>((a, b) =>
      db.from("invoices").select("id,shop_id,amount").eq("status", "carried").is("rolled_into", null).order("id").range(a, b)
    ),
    fetchAll<{ shop_id: string; period_start: string; period_end: string }>((a, b) =>
      db
        .from("invoices")
        .select("id,shop_id,period_start,period_end")
        .not("razorpay_subscription_id", "is", null)
        .eq("status", "paid")
        .gte("period_end", monthStart)
        .order("id")
        .range(a, b)
    ),
  ]);
  const periodsOf = groupBy(periods, (p) => p.shop_id);
  const ordersOf = groupBy(orders, (o) => o.shop_id);
  const carriedOf = groupBy(carried, (c) => c.shop_id);
  const autopaidOf = groupBy(autopaid, (i) => i.shop_id);
  const billed = new Set(existing.map((i) => `${i.shop_id} ${i.plan} ${i.period_start}`));
  const monthDays: string[] = [];
  for (let d = monthStart; d <= monthEnd; d = addDays(d, 1)) monthDays.push(d);

  let created = 0;
  await mapLimit(shops, 5, async (shop) => {
    const mine = periodsOf.get(shop.id) ?? [];
    const make = async (b: Bill) => {
      if (billed.has(`${shop.id} ${b.plan} ${b.period_start}`)) return;
      const inv = await createInvoice(shop, b, carriedOf.get(shop.id) ?? []);
      if (!inv) return;
      created++;
      // small amounts wait for the next bill, which may be the one made a moment later
      carriedOf.set(shop.id, inv.carried ? [inv.carried] : []);
    };

    // 5% plan: weekly bill
    const billable = (ordersOf.get(shop.id) ?? []).filter((o) => {
      const day = istDate(new Date(o.billable_at));
      return o.payment_status !== "refunded" && day >= shop.billing_starts_on && planOn(mine, day) === "commission";
    });
    if (billable.length) {
      await make({
        plan: "commission",
        period_start: weekStart,
        period_end: weekEnd,
        orders_count: billable.length,
        order_value: round2(billable.reduce((a, o) => a + Number(o.total), 0)),
        fee: round2(billable.reduce((a, o) => a + Number(o.commission), 0)),
      });
    }

    // ₹1,999 plan: bill last month, counting only the days the shop was on it
    const covered = autopaidOf.get(shop.id) ?? [];
    const monthlyDays = monthDays.filter(
      (d) =>
        d >= shop.billing_starts_on &&
        planOn(mine, d) === "monthly" &&
        !covered.some((c) => c.period_start <= d && d <= c.period_end)
    ).length;
    if (monthlyDays && !unsure.has(shop.id)) {
      await make({
        plan: "monthly",
        period_start: monthStart,
        period_end: monthEnd,
        orders_count: 0,
        order_value: 0,
        fee: round2((MONTHLY_PLAN_PRICE * monthlyDays) / monthDays.length),
      });
    }
  });

  // Bills whose payment link couldn't be made earlier, and links that were paid but missed by the webhook
  const open = await fetchAll<OpenInvoice>((a, b) =>
    db.from("invoices").select("id,razorpay_link_id").eq("status", "open").order("id").range(a, b)
  );
  await checkOpenInvoices(open);
  return { created, weekStart, monthStart };
}

type BilledOrder = { shop_id: string; total: number; commission: number; payment_status: string; billable_at: string };
type Carried = { id: string; shop_id: string; amount: number };
type Bill = { plan: Plan; period_start: string; period_end: string; orders_count: number; order_value: number; fee: number };
type OpenInvoice = { id: string; razorpay_link_id: string | null };

function groupBy<T>(rows: T[], key: (r: T) => string) {
  const m = new Map<string, T[]>();
  for (const r of rows) {
    const k = key(r);
    const list = m.get(k);
    if (list) list.push(r);
    else m.set(k, [r]);
  }
  return m;
}

/** Makes missing payment links and checks existing ones, a few at a time (Razorpay limits how fast we may ask). */
export async function checkOpenInvoices(open: OpenInvoice[]) {
  await mapLimit(open, 5, (inv) =>
    inv.razorpay_link_id ? checkPaymentLink({ id: inv.id, razorpay_link_id: inv.razorpay_link_id }) : ensurePaymentLink(inv.id)
  );
}

async function createInvoice(shop: ShopRow, b: Bill, carried: Carried[]) {
  const db = supabaseAdmin();
  const carriedIn = round2(carried.reduce((a, c) => a + Number(c.amount), 0));
  const amount = round2(b.fee + carriedIn);
  const isSmall = amount < MIN_BILL_AMOUNT;

  const { data: inv, error } = await db
    .from("invoices")
    .insert({
      shop_id: shop.id,
      ...b,
      carried_in: carriedIn,
      amount,
      status: isSmall ? "carried" : "open",
      due_at: isSmall ? null : istStart(addDays(istDate(), BILL_GRACE_DAYS + 1)),
      note: isSmall ? `Less than ₹${MIN_BILL_AMOUNT}, added to your next bill` : null,
    })
    .select("id")
    .single();
  if (error || !inv) return null; // another run created it first

  if (carried.length) {
    await db.from("invoices").update({ rolled_into: inv.id }).in("id", carried.map((c) => c.id));
  }
  // the payment link is made with the other open bills at the end of the run
  return { carried: isSmall ? { id: inv.id as string, shop_id: shop.id, amount } : null };
}

export async function ensurePaymentLink(invoiceId: string) {
  if (!razorpayConfigured()) return;
  const db = supabaseAdmin();
  const { data } = await db.from("invoices").select("*,shops(name,owner_name,phone)").eq("id", invoiceId).single();
  if (!data || data.status !== "open" || data.razorpay_link_id) return;
  const { shops: shop, ...inv } = data;
  try {
    const link = await createPaymentLink({
      amount: Number(inv.amount),
      referenceId: inv.id,
      description: `Xero · ${shop?.name ?? "shop"} · ${invoiceLabel(inv)}`,
      customerName: shop?.owner_name ?? "",
      customerPhone: shop?.phone ?? "",
      callbackUrl: `${process.env.NEXT_PUBLIC_SITE_URL ?? "https://xero.fndora.com"}/owner/billing?paid=1`,
    });
    await db.from("invoices").update({ razorpay_link_id: link.id, razorpay_link_url: link.short_url }).eq("id", inv.id);
  } catch (e) {
    console.error("payment link failed", e);
  }
}

/** Checks Razorpay for a bill's payment (backup for a missed webhook). */
async function checkPaymentLink(inv: { id: string; razorpay_link_id: string }) {
  if (!razorpayConfigured()) return;
  try {
    const link = await fetchPaymentLink(inv.razorpay_link_id);
    if (link.status === "paid") await markInvoicePaid(inv.id, link.payments?.[0]?.payment_id ?? null);
  } catch (e) {
    console.error("payment link check failed", e);
  }
}

export async function markInvoicePaid(invoiceId: string, paymentId: string | null, note?: string) {
  await supabaseAdmin()
    .from("invoices")
    .update({
      status: "paid",
      paid_at: new Date().toISOString(),
      razorpay_payment_id: paymentId,
      ...(note ? { note } : {}),
    })
    .eq("id", invoiceId)
    .eq("status", "open");
}

export async function isShopPaused(shopId: string) {
  const { data } = await supabaseAdmin().rpc("shop_is_paused", { p_shop: shopId });
  return !!data;
}
