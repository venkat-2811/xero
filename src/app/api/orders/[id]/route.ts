import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { loadOrderForCustomer } from "@/lib/server-utils";
import { PUBLIC_SHOP_COLS } from "@/lib/data";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const token = new URL(req.url).searchParams.get("t");
  const order = await loadOrderForCustomer(id, token);
  if (!order || order.status === "draft") return NextResponse.json({ error: "Order not found" }, { status: 404 });

  const db = supabaseAdmin();
  const [{ data: shop }, { data: items }, ahead] = await Promise.all([
    db.from("shops").select(PUBLIC_SHOP_COLS).eq("id", order.shop_id).single(),
    db
      .from("order_items")
      .select("id,kind,file_name,source_kind,page_count,page_range,printed_pages,detail,color,duplex,paper,copies,service_name,qty,unit_price,amount")
      .eq("order_id", id)
      .order("position"),
    order.status === "queued" || order.status === "printing"
      ? db
          .from("orders")
          .select("status")
          .eq("shop_id", order.shop_id)
          .eq("queue_date", order.queue_date)
          .in("status", ["queued", "printing"])
          .lt("queue_no", order.queue_no)
      : Promise.resolve({ data: [] as { status: string }[] }),
  ]);

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { access_token, razorpay_order_id, commission, shop_amount, ...safe } = order;
  const aheadRows = ahead.data ?? [];
  return NextResponse.json({
    order: safe,
    shop,
    items,
    ahead: aheadRows.length,
    aheadPrinting: aheadRows.filter((r) => r.status === "printing").length,
  });
}
