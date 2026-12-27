import { NextResponse, after } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { deleteOrderFiles, loadOrderForCustomer, payShopForOrder } from "@/lib/server-utils";

// The customer has the prints in hand: close the order and delete the files.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = await req.json().catch(() => ({}));
  const order = await loadOrderForCustomer(id, b?.token ?? null);
  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  if (order.status === "completed") return NextResponse.json({ ok: true });
  if (order.status !== "ready") return NextResponse.json({ error: "The shop hasn't marked this order ready yet." }, { status: 409 });
  // only the shop can say the money arrived
  if (order.payment_status !== "paid") return NextResponse.json({ error: "Please pay the shop first." }, { status: 409 });

  const { error } = await supabaseAdmin()
    .from("orders")
    .update({ status: "completed", completed_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "ready");
  if (error) return NextResponse.json({ error: "Couldn't save. Please try again." }, { status: 500 });
  after(async () => {
    await deleteOrderFiles(order); // retried by the cleanup if it fails
    await payShopForOrder(id);
  });
  return NextResponse.json({ ok: true });
}
