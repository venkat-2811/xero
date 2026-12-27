import { NextResponse, after } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { deleteOrderFiles } from "@/lib/server-utils";
import { refundPayment } from "@/lib/razorpay";

// Shop owner cancels an order. Online payments are refunded automatically (shop's share is pulled back too).
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await supabaseServer();
  // RLS: this only finds the order if it belongs to the logged-in owner's shop
  const { data: order } = await sb.from("orders").select("*").eq("id", id).maybeSingle();
  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  if (order.status === "completed" || order.status === "cancelled") {
    return NextResponse.json({ error: "This order is already closed." }, { status: 409 });
  }

  const db = supabaseAdmin();
  let refunded = false;
  if (order.payment_method === "online" && order.payment_status === "paid" && order.razorpay_payment_id) {
    try {
      await refundPayment(order.razorpay_payment_id);
      refunded = true;
    } catch (e) {
      console.error(e);
      return NextResponse.json({ error: "Refund failed. Please try again in a minute." }, { status: 502 });
    }
  }
  await db
    .from("orders")
    .update({
      status: "cancelled",
      ...(refunded ? { payment_status: "refunded", refunded_at: new Date().toISOString() } : {}),
    })
    .eq("id", id);
  after(() => deleteOrderFiles(order)); // retried by the nightly cleanup if it fails
  return NextResponse.json({ ok: true, refunded });
}
