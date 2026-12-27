import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { deleteOrderFiles, loadOrderForCustomer } from "@/lib/server-utils";

// The customer left before placing the order: delete what was already uploaded, straight away.
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const order = await loadOrderForCustomer(String(b?.orderId ?? ""), String(b?.token ?? ""));
  if (order?.status === "draft") {
    const [gone] = await deleteOrderFiles(order);
    if (gone) await supabaseAdmin().from("orders").delete().eq("id", order.id).eq("status", "draft");
  }
  return NextResponse.json({ ok: true });
}
