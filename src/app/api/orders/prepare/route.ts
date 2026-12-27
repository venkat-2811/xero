import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getShopLive } from "@/lib/data";
import { newToken } from "@/lib/server-utils";

// Step 1 of placing an order: create a draft and hand back one private upload slot per file.
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const slug = String(body?.slug ?? "");
  const count = Number(body?.count ?? 0);
  if (!slug || !Number.isInteger(count) || count < 0 || count > 30) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const shop = await getShopLive(slug);
  if (!shop) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
  if (shop.paused) {
    return NextResponse.json({ error: "This shop isn't taking orders on Xero right now. Please ask at the counter." }, { status: 403 });
  }

  const db = supabaseAdmin();
  const token = newToken();
  const orderId = randomUUID();
  const paths = Array.from({ length: count }, (_, i) => `${shop.id}/${orderId}/${i + 1}-${newToken().slice(0, 8)}.pdf`);
  const [{ error }, ...slots] = await Promise.all([
    db.from("orders").insert({ id: orderId, shop_id: shop.id, access_token: token, status: "draft" }),
    ...paths.map((path) => db.storage.from("jobs").createSignedUploadUrl(path)),
  ]);
  if (error) return NextResponse.json({ error: "Couldn't start the order" }, { status: 500 });
  if (slots.some((s) => s.error || !s.data)) return NextResponse.json({ error: "Couldn't prepare upload" }, { status: 500 });

  return NextResponse.json({ orderId, token, uploads: slots.map((s, i) => ({ path: paths[i], token: s.data!.token })) });
}
