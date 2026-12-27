import "server-only";
import { supabaseAdmin } from "./supabase/admin";
import { createPaymentLink, fetchPaymentLink, razorpayConfigured } from "./razorpay";
import { BILL_GRACE_DAYS, MIN_BILL_AMOUNT, MONTHLY_PLAN_PRICE, type Plan } from "./config";
import { round2 } from "./pricing";

import {
  addDays,
  daysInMonth,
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

  const [{ data: shops }, { data: periods }] = await Promise.all([
    db.from("shops").select("id,name,owner_name,phone,billing_starts_on"),
    db.from("plan_periods").select("shop_id,plan,starts_on"),
  ]);
  const created: string[] = [];

  for (const shop of (shops ?? []) as ShopRow[]) {
    const mine = ((periods ?? []) as PlanPeriod[]).filter((p) => p.shop_id === shop.id);

    // 5% plan: weekly bill for orders printed / handed over last week
    const { data: orders } = await db
      .from("orders")
      .select("total,commission,payment_method,payment_status,billable_at")
      .eq("shop_id", shop.id)
      .gte("billable_at", istStart(weekStart))
      .lt("billable_at", istStart(addDays(weekEnd, 1)));
    const billable = (orders ?? []).filter(
      (o) =>
        o.payment_method !== "online" && // online orders: Xero's share was already deducted at payment
        o.payment_status !== "refunded" &&
        Number(o.commission) > 0 && // orders placed on the free plan carry no fee
        istDate(new Date(o.billable_at)) >= shop.billing_starts_on &&
        planOn(mine, istDate(new Date(o.billable_at))) === "commission"
    );
    if (billable.length) {
      const id = await createInvoice(shop, {
        plan: "commission",
        period_start: weekStart,
        period_end: weekEnd,
        orders_count: billable.length,
        order_value: round2(billable.reduce((a, o) => a + Number(o.total), 0)),
        fee: round2(billable.reduce((a, o) => a + Number(o.commission), 0)),
      });
      if (id) created.push(id);
    }

    // ₹999 plan: bill last month, counting only the days the shop was on it
    let monthlyDays = 0;
    for (let d = monthStart; d <= monthEnd; d = addDays(d, 1))
      if (d >= shop.billing_starts_on && planOn(mine, d) === "monthly") monthlyDays++;
    if (monthlyDays > 0) {
      const id = await createInvoice(shop, {
        plan: "monthly",
        period_start: monthStart,
        period_end: monthEnd,
        orders_count: 0,
        order_value: 0,
        fee: round2((MONTHLY_PLAN_PRICE * monthlyDays) / daysInMonth(monthStart)),
      });
      if (id) created.push(id);
    }
  }

  // Bills whose payment link couldn't be made earlier, and links that were paid but missed by the webhook
  const { data: open } = await db.from("invoices").select("id,shop_id,razorpay_link_id").eq("status", "open");
  for (const inv of open ?? []) {
    if (!inv.razorpay_link_id) await ensurePaymentLink(inv.id);
    else await refreshInvoice(inv.id);
  }
  return { created: created.length, weekStart, monthStart };
}

async function createInvoice(
  shop: ShopRow,
  b: { plan: Plan; period_start: string; period_end: string; orders_count: number; order_value: number; fee: number }
) {
  const db = supabaseAdmin();
  const { data: exists } = await db
    .from("invoices")
    .select("id")
    .eq("shop_id", shop.id)
    .eq("plan", b.plan)
    .eq("period_start", b.period_start)
    .maybeSingle();
  if (exists) return null;

  const { data: carried } = await db
    .from("invoices")
    .select("id,amount")
    .eq("shop_id", shop.id)
    .eq("status", "carried")
    .is("rolled_into", null);
  const carriedIn = round2((carried ?? []).reduce((a, c) => a + Number(c.amount), 0));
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

  if (carried?.length) {
    await db.from("invoices").update({ rolled_into: inv.id }).in("id", carried.map((c) => c.id));
  }
  if (!isSmall) await ensurePaymentLink(inv.id);
  return inv.id as string;
}

export async function ensurePaymentLink(invoiceId: string) {
  if (!razorpayConfigured()) return;
  const db = supabaseAdmin();
  const { data: inv } = await db.from("invoices").select("*").eq("id", invoiceId).single();
  if (!inv || inv.status !== "open" || inv.razorpay_link_id) return;
  const { data: shop } = await db.from("shops").select("name,owner_name,phone").eq("id", inv.shop_id).single();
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
export async function refreshInvoice(invoiceId: string) {
  const db = supabaseAdmin();
  const { data: inv } = await db.from("invoices").select("id,status,razorpay_link_id").eq("id", invoiceId).single();
  if (!inv || inv.status !== "open" || !inv.razorpay_link_id || !razorpayConfigured()) return;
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
