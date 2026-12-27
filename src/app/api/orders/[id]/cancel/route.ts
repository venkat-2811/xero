import { NextResponse, after } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { deleteOrderFiles, loadOrderForCustomer } from "@/lib/server-utils";

// Customer can cancel only before the shop starts printing and before paying.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = await req.json().catch(() => ({}));
  const order = await loadOrderForCustomer(id, b?.token ?? null);
  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  if (!["queued", "awaiting_payment"].includes(order.status) || order.payment_status !== "pending") {
    return NextResponse.json({ error: "This order can't be cancelled now. Please talk to the shop." }, { status: 409 });
  }
  await supabaseAdmin().from("orders").update({ status: "cancelled" }).eq("id", id);
  after(() => deleteOrderFiles(order)); // retried by the nightly cleanup if it fails
  return NextResponse.json({ ok: true });
}
