import { NextResponse } from "next/server";
import { loadOrderForCustomer, markOnlinePaid } from "@/lib/server-utils";
import { verifyCheckoutSignature } from "@/lib/razorpay";

// Called by the browser right after Razorpay Checkout succeeds.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = await req.json().catch(() => ({}));
  const order = await loadOrderForCustomer(id, b?.token ?? null);
  if (!order || !order.razorpay_order_id) return NextResponse.json({ error: "Order not found" }, { status: 404 });

  const paymentId = String(b.razorpay_payment_id ?? "");
  const ok =
    b.razorpay_order_id === order.razorpay_order_id &&
    verifyCheckoutSignature(order.razorpay_order_id, paymentId, String(b.razorpay_signature ?? ""));
  if (!ok) return NextResponse.json({ error: "Payment could not be verified." }, { status: 400 });

  await markOnlinePaid(order.id, paymentId);
  return NextResponse.json({ ok: true });
}
