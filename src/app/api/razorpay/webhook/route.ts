import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { markOnlinePaid, normalisePayoutStatus } from "@/lib/server-utils";
import { syncById } from "@/lib/autopay";
import { markInvoicePaid } from "@/lib/billing";
import { verifyWebhookSignature } from "@/lib/razorpay";

// Backup for when the customer's browser closes before confirming payment.
// Razorpay Dashboard → Webhooks → URL: https://<your-site>/api/razorpay/webhook, events: payment_link.paid, order.paid, subscription.*
// (payouts mode) RazorpayX Dashboard → Webhooks → same URL, events: payout.processed, payout.reversed, payout.failed
export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifyWebhookSignature(raw, req.headers.get("x-razorpay-signature") ?? "")) {
    return NextResponse.json({ error: "bad signature" }, { status: 400 });
  }
  let evt;
  try {
    evt = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "bad body" }, { status: 400 });
  }
  if (evt.event === "order.paid" || evt.event === "payment.captured") {
    const payment = evt.payload?.payment?.entity;
    const rpOrderId = payment?.order_id ?? evt.payload?.order?.entity?.id;
    if (rpOrderId && payment?.id) {
      const { data: order } = await supabaseAdmin()
        .from("orders")
        .select("id")
        .eq("razorpay_order_id", rpOrderId)
        .maybeSingle();
      if (order) await markOnlinePaid(order.id, payment.id);
    }
  }
  if (evt.event === "payment_link.paid") {
    // A shop paid its Xero bill
    const link = evt.payload?.payment_link?.entity;
    const paymentId = evt.payload?.payment?.entity?.id ?? null;
    // This Razorpay account is shared with other Fndora products: only handle Xero's own bills
    const ref = String(link?.reference_id ?? "");
    if (link?.notes?.xero_invoice && /^[0-9a-f-]{36}$/i.test(ref)) await markInvoicePaid(ref, paymentId);
  }
  if (typeof evt.event === "string" && evt.event.startsWith("subscription.")) {
    // A shop's autopay changed. The page and the nightly billing also check, so these events are optional.
    const id = evt.payload?.subscription?.entity?.id;
    if (typeof id === "string") await syncById(id);
  }
  if (typeof evt.event === "string" && evt.event.startsWith("payout.")) {
    // RazorpayX: payout.processed / payout.reversed / payout.failed / payout.rejected ...
    const p = evt.payload?.payout?.entity;
    if (p?.id) {
      await supabaseAdmin()
        .from("orders")
        .update({ payout_status: normalisePayoutStatus(p.status) })
        .eq("payout_id", p.id);
    }
  }
  return NextResponse.json({ ok: true });
}
