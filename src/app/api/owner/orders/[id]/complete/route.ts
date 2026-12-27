import { NextResponse, after } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { deleteOrderFiles, payShopForOrder } from "@/lib/server-utils";

// Shop owner hands the prints over: close the order, delete the customer's files,
// and (payouts mode) send the shop its share right away.
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await supabaseServer();
  const { data: order } = await sb.from("orders").select("*").eq("id", id).maybeSingle(); // RLS: own shop only
  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  if (order.status === "completed") return NextResponse.json({ ok: true });
  if (order.status === "cancelled") return NextResponse.json({ error: "This order was cancelled." }, { status: 409 });

  const now = new Date().toISOString();
  const db = supabaseAdmin();
  const { error } = await db
    .from("orders")
    .update({
      status: "completed",
      completed_at: now,
      ...(order.payment_status === "paid" ? {} : { payment_status: "paid", paid_at: now }),
    })
    .eq("id", id);
  if (error) return NextResponse.json({ error: "Couldn't save. Please try again." }, { status: 500 });
  // the owner doesn't wait for this part; the nightly cleanup retries it if anything fails
  after(async () => {
    await deleteOrderFiles(order);
    await payShopForOrder(id);
  });
  return NextResponse.json({ ok: true });
}
