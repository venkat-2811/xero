import "server-only";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { supabaseAdmin } from "./supabase/admin";
import { paymentMethodsFor } from "./server-utils";
import type { PublicShop, Service } from "./types";

export const PUBLIC_SHOP_COLS =
  "id,slug,name,owner_name,phone,upi_id,address,area,city,lat,lng,hours,is_open,accepts_remote,accepts_counter";

/** Cache label for one shop's name, address and prices. Cleared when its owner saves a change. */
export const shopTag = (slug: string) => `shop:${slug}`;

/**
 * A shop's profile and prices change rarely, so they're kept ready for a minute.
 * Whether it's open, its queue and whether it's paused are never cached (getShopLive),
 * and the final price is always worked out from fresh data when an order is placed.
 */
export const getShopPage = cache((slug: string) =>
  unstable_cache(
    async () => {
      const { data, error } = await supabaseAdmin()
        .from("shops")
        .select(`${PUBLIC_SHOP_COLS},razorpay_account_id,services(*)`)
        .eq("slug", slug)
        .eq("services.is_active", true)
        .order("sort", { referencedTable: "services" })
        .order("name", { referencedTable: "services" })
        .maybeSingle();
      if (error) throw new Error(error.message); // don't remember a failure
      if (!data) return null;
      const { razorpay_account_id, services, ...shop } = data as unknown as PublicShop & {
        razorpay_account_id: string | null;
        services: Service[];
      };
      return {
        shop: shop as PublicShop,
        services: services.map((s) => ({ ...s, price: Number(s.price) })),
        payments: paymentMethodsFor({ ...shop, razorpay_account_id }), // the account id itself never leaves the server
      };
    },
    ["shop-page", slug],
    { revalidate: 60, tags: [shopTag(slug)] }
  )()
);

export type ShopLive = { id: string; is_open: boolean; in_queue: number; paused: boolean };

/** Right now: open or closed, people waiting, paused for an unpaid bill. */
export async function getShopLive(slug: string) {
  const { data, error } = await supabaseAdmin().rpc("shop_live", { p_slug: slug });
  if (error) throw new Error(error.message);
  return data as ShopLive | null;
}

/** Only what changes while the customer waits: status, payment, people ahead. */
export async function getOrderPulse(id: string, token: string | null) {
  if (!token || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await supabaseAdmin().rpc("order_pulse", { p_id: id, p_token: token });
  if (error) throw new Error(error.message);
  return data;
}

/** The customer's live order page in one database call. Null if the link's secret doesn't match. */
export async function getOrderView(id: string, token: string | null) {
  if (!token || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await supabaseAdmin().rpc("order_view", { p_id: id, p_token: token });
  if (error) throw new Error(error.message);
  return data;
}
