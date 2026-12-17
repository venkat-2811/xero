import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { loadOrderForCustomer } from "@/lib/server-utils";
import { razorpayKeyId } from "@/lib/razorpay";

// Lets a customer retry paying an online order (e.g. they closed the payment window).
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = await req.json().catch(() => ({}));
  const order = await loadOrderForCustomer(id, b?.token ?? null);
  if (!order || order.status !== "awaiting_payment" || !order.razorpay_order_id) {
    return NextResponse.json({ error: "Nothing to pay" }, { status: 409 });
  }
  const { data: shop } = await supabaseAdmin().from("shops").select("name").eq("id", order.shop_id).single();
  return NextResponse.json({
    key: razorpayKeyId(),
    order_id: order.razorpay_order_id,
    amount: Math.round(Number(order.total) * 100),
    name: shop?.name ?? "Xero",
    prefill: { name: order.customer_name ?? undefined, contact: order.customer_phone ?? undefined },
  });
}
