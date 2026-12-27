import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { loadOrderForCustomer } from "@/lib/server-utils";

// Customer taps "I've paid". The shop owner still confirms it on their side.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = await req.json().catch(() => ({}));
  const order = await loadOrderForCustomer(id, b?.token ?? null);
  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  if (order.payment_method === "upi" && order.payment_status === "pending") {
    const { error } = await supabaseAdmin()
      .from("orders")
      .update({ payment_status: "claimed" })
      .eq("id", id)
      .eq("payment_status", "pending"); // never undo a payment the shop confirmed a moment ago
    if (error) return NextResponse.json({ error: "That didn't go through. Please try again." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
