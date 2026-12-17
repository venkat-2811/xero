import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { markOnlinePaid, normalisePayoutStatus } from "@/lib/server-utils";
import { verifyWebhookSignature } from "@/lib/razorpay";

// Backup for when the customer's browser closes before confirming payment.
// Razorpay Dashboard → Webhooks → URL: https://<your-site>/api/razorpay/webhook, events: order.paid
// (payouts mode) RazorpayX Dashboard → Webhooks → same URL, events: payout.processed, payout.reversed, payout.failed
export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifyWebhookSignature(raw, req.headers.get("x-razorpay-signature") ?? "")) {
    return NextResponse.json({ error: "bad signature" }, { status: 400 });
  }
  const evt = JSON.parse(raw);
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
