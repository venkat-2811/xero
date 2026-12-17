import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { newToken } from "@/lib/server-utils";
import { isShopPaused } from "@/lib/billing";

// Step 1 of placing an order: create a draft and hand back one private upload slot per file.
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const slug = String(body?.slug ?? "");
  const count = Number(body?.count ?? 0);
  if (!slug || !Number.isInteger(count) || count < 0 || count > 30) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const db = supabaseAdmin();
  const { data: shop } = await db.from("shops").select("id,is_open").eq("slug", slug).maybeSingle();
  if (!shop) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
  if (await isShopPaused(shop.id)) {
    return NextResponse.json({ error: "This shop isn't taking orders on Xero right now. Please ask at the counter." }, { status: 403 });
  }

  const token = newToken();
  const { data: order, error } = await db
    .from("orders")
    .insert({ shop_id: shop.id, access_token: token, status: "draft" })
    .select("id")
    .single();
  if (error || !order) return NextResponse.json({ error: "Couldn't start the order" }, { status: 500 });

  const uploads: { path: string; token: string }[] = [];
  for (let i = 0; i < count; i++) {
    const path = `${shop.id}/${order.id}/${i + 1}-${newToken().slice(0, 8)}.pdf`;
    const { data, error: e } = await db.storage.from("jobs").createSignedUploadUrl(path);
    if (e || !data) return NextResponse.json({ error: "Couldn't prepare upload" }, { status: 500 });
    uploads.push({ path, token: data.token });
  }

  return NextResponse.json({ orderId: order.id, token, uploads });
}
