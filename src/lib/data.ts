import "server-only";
import { supabaseAdmin } from "./supabase/admin";
import type { PublicShop, Service } from "./types";

export const PUBLIC_SHOP_COLS =
  "id,slug,name,owner_name,phone,upi_id,address,area,city,lat,lng,hours,is_open,accepts_remote,accepts_counter";

export function istToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

export async function getShopBySlug(slug: string) {
  const db = supabaseAdmin();
  const { data } = await db.from("shops").select(PUBLIC_SHOP_COLS).eq("slug", slug).maybeSingle();
  return data as PublicShop | null;
}

export async function getServices(shopId: string) {
  const db = supabaseAdmin();
  const { data } = await db
    .from("services")
    .select("*")
    .eq("shop_id", shopId)
    .eq("is_active", true)
    .order("sort")
    .order("name");
  return ((data ?? []) as Service[]).map((s) => ({ ...s, price: Number(s.price) }));
}

/** Orders waiting or printing right now, per shop. */
export async function getQueueCounts(shopIds: string[]) {
  const counts: Record<string, number> = {};
  if (!shopIds.length) return counts;
  const db = supabaseAdmin();
  const { data } = await db
    .from("orders")
    .select("shop_id")
    .in("shop_id", shopIds)
    .eq("queue_date", istToday())
    .in("status", ["queued", "printing"]);
  for (const r of data ?? []) counts[r.shop_id] = (counts[r.shop_id] ?? 0) + 1;
  return counts;
}

export async function getShopPaymentMethods(shopId: string) {
  const { paymentMethodsFor } = await import("./server-utils");
  const db = supabaseAdmin();
  const { data } = await db.from("shops").select("razorpay_account_id,upi_id,accepts_counter").eq("id", shopId).single();
  return data ? paymentMethodsFor(data) : [];
}
