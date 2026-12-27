import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { shopTag } from "@/lib/data";

// Called after an owner saves a price or shop detail, so customers see it on their next page load.
export async function POST() {
  const sb = await supabaseServer();
  const { data: shop } = await sb.from("shops").select("slug").maybeSingle(); // RLS: the owner's own shop
  if (shop) revalidateTag(shopTag(shop.slug));
  return NextResponse.json({ ok: !!shop });
}
