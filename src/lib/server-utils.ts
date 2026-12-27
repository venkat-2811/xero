import "server-only";
import { randomBytes } from "crypto";
import { supabaseAdmin } from "./supabase/admin";
import {
  createContact,
  createUpiPayout,
  createVpaFundAccount,
  payoutMode,
  payoutsConfigured,
  razorpayConfigured,
  refundPayment,
} from "./razorpay";
import { mapLimit } from "./parallel";
import type { PaymentMethod } from "./config";

export const newToken = () => randomBytes(18).toString("hex");

export async function loadOrderForCustomer(id: string, token: string | null) {
  if (!token || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const db = supabaseAdmin();
  const { data } = await db.from("orders").select("*").eq("id", id).eq("access_token", token).maybeSingle();
  return data;
}

/** Which ways a customer can pay at this shop right now. */
export function onlineAvailable(shop: { razorpay_account_id?: string | null; upi_id: string | null }) {
  if (!razorpayConfigured()) return false;
  return payoutMode() === "route" ? !!shop.razorpay_account_id : payoutsConfigured() && !!shop.upi_id;
}

export function paymentMethodsFor(shop: {
  razorpay_account_id?: string | null;
  upi_id: string | null;
  accepts_counter: boolean;
}): PaymentMethod[] {
  const methods: PaymentMethod[] = [];
  const online = onlineAvailable(shop);
  if (online) methods.push("online"); // shown as "Coming soon" until Razorpay is set up for this shop
  if (shop.upi_id) methods.push("upi"); // customer pays the shop's own UPI directly; the owner confirms it
  if (shop.accepts_counter) methods.push("counter"); // cash at the shop, only for customers inside the shop
  return methods;
}

/** Marks an online order paid and puts it in the queue. Safe to call more than once. */
export async function markOnlinePaid(orderId: string, paymentId: string) {
  const db = supabaseAdmin();
  const { data: current } = await db.from("orders").select("status,payment_status").eq("id", orderId).single();
  if (current?.status === "cancelled") {
    // Paid after the order expired: give the money back instead of printing.
    if (current.payment_status !== "refunded") {
      await refundPayment(paymentId).catch(console.error);
      await db
        .from("orders")
        .update({ payment_status: "refunded", razorpay_payment_id: paymentId, refunded_at: new Date().toISOString() })
        .eq("id", orderId);
    }
    return;
  }
  await db
    .from("orders")
    .update({ payment_status: "paid", razorpay_payment_id: paymentId, paid_at: new Date().toISOString() })
    .eq("id", orderId)
    .neq("payment_status", "paid");
  const { error } = await db.rpc("assign_queue_number", { p_order: orderId });
  if (error && !/cannot be queued/.test(error.message)) throw error;
}

/** Deletes every stored file of an order and stamps files_deleted_at. */
export const deleteOrderFiles = (order: { id: string; shop_id: string }) => deleteFilesOf([order]);

/**
 * Deletes the stored files of many orders together. An order is only stamped as "files deleted" once
 * they are really gone; anything that fails is picked up again by the nightly cleanup.
 */
export async function deleteFilesOf(orders: { id: string; shop_id: string }[]) {
  const db = supabaseAdmin();
  const bucket = db.storage.from("jobs");
  const found = await mapLimit(orders, 10, async (o) => {
    const folder = `${o.shop_id}/${o.id}`;
    const { data, error } = await bucket.list(folder, { limit: 1000 });
    return { id: o.id, ok: !error, paths: (data ?? []).map((f) => `${folder}/${f.name}`) };
  });
  const gone: string[] = [];
  // whole orders per batch, so a failed batch never leaves a half-deleted order marked as done
  for (let i = 0; i < found.length; i += 50) {
    const part = found.slice(i, i + 50).filter((f) => f.ok);
    const paths = part.flatMap((f) => f.paths);
    if (paths.length) {
      const { error } = await bucket.remove(paths);
      if (error) {
        console.error("file delete failed", error);
        continue;
      }
    }
    gone.push(...part.map((f) => f.id));
  }
  const now = new Date().toISOString();
  for (let i = 0; i < gone.length; i += 200) {
    await db.from("orders").update({ files_deleted_at: now }).in("id", gone.slice(i, i + 200));
  }
  return gone;
}

/**
 * Payouts mode only: sends the shop its share to its UPI ID. Called when the order is handed over,
 * so a cancelled order never needs money pulled back from the shop. Safe to call twice.
 */
export async function payShopForOrder(orderId: string) {
  if (payoutMode() !== "payouts" || !payoutsConfigured()) return;
  const db = supabaseAdmin();
  const { data: o } = await db
    .from("orders")
    .select("id,shop_id,payment_method,payment_status,shop_amount,payout_id,payout_status,customer_name")
    .eq("id", orderId)
    .single();
  if (!o || o.payment_method !== "online" || o.payment_status !== "paid") return;
  if (o.payout_id && !["failed", "rejected", "reversed", "cancelled"].includes(o.payout_status ?? "")) return;

  const { data: shop } = await db
    .from("shops")
    .select("id,name,phone,upi_id,payout_contact_id,payout_fund_account_id,payout_vpa")
    .eq("id", o.shop_id)
    .single();
  if (!shop?.upi_id) {
    await db.from("orders").update({ payout_status: "failed" }).eq("id", o.id);
    return;
  }

  try {
    let contactId = shop.payout_contact_id;
    let fundId = shop.payout_vpa === shop.upi_id ? shop.payout_fund_account_id : null;
    if (!contactId) contactId = (await createContact(shop.name, shop.id, shop.phone)).id;
    if (!fundId) fundId = (await createVpaFundAccount(contactId, shop.upi_id)).id;
    if (contactId !== shop.payout_contact_id || fundId !== shop.payout_fund_account_id) {
      await db
        .from("shops")
        .update({ payout_contact_id: contactId, payout_fund_account_id: fundId, payout_vpa: shop.upi_id })
        .eq("id", shop.id);
    }
    const payout = await createUpiPayout({
      fundAccountId: fundId,
      amount: Number(o.shop_amount),
      orderId: o.id,
      narration: `Xero ${o.customer_name ?? ""}`,
    });
    await db
      .from("orders")
      .update({ payout_id: payout.id, payout_status: normalisePayoutStatus(payout.status), payout_at: new Date().toISOString() })
      .eq("id", o.id);
  } catch (e) {
    console.error("payout failed", e);
    await db.from("orders").update({ payout_status: "failed" }).eq("id", o.id);
  }
}

export function normalisePayoutStatus(s: string) {
  const known = ["queued", "processing", "processed", "reversed", "failed", "rejected", "cancelled"];
  return known.includes(s) ? s : "pending";
}
