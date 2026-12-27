"use server";

import { revalidatePath } from "next/cache";
import { cleanPhone } from "@/lib/phone";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/admin-data";
import { ensurePaymentLink, generateBills, markInvoicePaid } from "@/lib/billing";
import { payShopForOrder } from "@/lib/server-utils";
import { addDays, istDate } from "@/lib/billing-shared";

export async function runBilling() {
  await requireAdmin();
  await generateBills();
  revalidatePath("/admin", "layout");
}

export async function settleInvoice(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("invoice_id"));
  const action = formData.get("action");
  if (action === "waive") {
    await supabaseAdmin().from("invoices").update({ status: "waived", note: "Waived by Xero" }).eq("id", id).eq("status", "open");
  } else if (action === "link") {
    await ensurePaymentLink(id);
  } else {
    await markInvoicePaid(id, null, "Paid directly to Xero (marked by admin)");
  }
  revalidatePath("/admin", "layout");
}

export async function linkAccount(formData: FormData) {
  await requireAdmin();
  const shopId = String(formData.get("shop_id"));
  const acc = String(formData.get("account") ?? "").trim();
  if (acc && !/^acc_[A-Za-z0-9]{6,30}$/.test(acc)) return;
  await supabaseAdmin().from("shops").update({ razorpay_account_id: acc || null }).eq("id", shopId);
  revalidatePath("/admin", "layout");
}

export async function retryPayout(formData: FormData) {
  await requireAdmin();
  await payShopForOrder(String(formData.get("order_id")));
  revalidatePath("/admin", "layout");
}

/* ---------------- shops added by Xero ---------------- */

/**
 * A link the owner opens to choose a password. It carries a one-time code that Supabase checks only
 * when the owner presses "Save", so WhatsApp's link preview can't use it up.
 */
async function passwordLink(email: string) {
  const { data, error } = await supabaseAdmin().auth.admin.generateLink({ type: "recovery", email });
  if (error || !data.properties?.hashed_token) throw new Error("Couldn't make a login link. Try again in a minute.");
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "https://xero.fndora.com";
  return `${site}/owner/set-password#${data.properties.hashed_token}`;
}

export type AddShopResult = { error?: string; shopId?: string; link?: string };

export async function addShop(_prev: AddShopResult, form: FormData): Promise<AddShopResult> {
  await requireAdmin();
  const text = (k: string, max = 120) => String(form.get(k) ?? "").trim().slice(0, max);
  const name = text("name", 80);
  const owner_name = text("owner_name", 80);
  const email = text("email").toLowerCase();
  const phone = cleanPhone(text("phone"));
  const address = text("address", 200);
  const area = text("area", 80);
  const upi = text("upi_id");
  const num = (k: string) => (form.get(k) ? Number(form.get(k)) : null);
  const lat = num("lat");
  const lng = num("lng");
  if (name.length < 2) return { error: "Enter the shop name." };
  if (owner_name.length < 2) return { error: "Enter the owner's name." };
  if (!phone) return { error: "Enter a 10-digit phone number." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email. The owner logs in with it." };
  if (!address) return { error: "Enter the shop address." };
  if (upi && !/^[\w.\-]{2,256}@[a-zA-Z][a-zA-Z0-9.\-]{1,64}$/.test(upi)) return { error: "That UPI ID doesn't look right (example: 98xxxxxx@ybl)." };

  const db = supabaseAdmin();
  // use the owner's account if they already signed up, otherwise make one
  const { data: list } = await db.auth.admin.listUsers({ perPage: 1000 });
  let userId = list?.users.find((u) => u.email?.toLowerCase() === email)?.id;
  let madeUser = false;
  if (userId) {
    const { data: has } = await db.from("shops").select("name").eq("owner_id", userId).maybeSingle();
    if (has) return { error: `${email} already has a shop: ${has.name}.` };
  } else {
    const { data, error } = await db.auth.admin.createUser({ email, email_confirm: true });
    if (error || !data.user) return { error: "Couldn't create the login for that email." };
    userId = data.user.id;
    madeUser = true;
  }

  const base =
    `${name} ${area}`
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 36) || "shop";
  const { data: shop, error } = await db
    .from("shops")
    .insert({
      owner_id: userId,
      name,
      owner_name,
      phone,
      address,
      area: area || null,
      city: text("city", 60) || "Hyderabad",
      hours: text("hours", 60) || null,
      upi_id: upi || null,
      lat: lat != null && Math.abs(lat) <= 90 ? lat : null,
      lng: lng != null && Math.abs(lng) <= 180 ? lng : null,
      initial_plan: ["commission", "monthly"].includes(String(form.get("plan"))) ? form.get("plan") : "later",
      slug: `${base}-${Math.random().toString(36).slice(2, 6)}`,
    })
    .select("id")
    .single();
  if (error || !shop) {
    if (madeUser) await db.auth.admin.deleteUser(userId);
    return { error: "Couldn't save the shop. Please try again." };
  }
  revalidatePath("/admin", "layout");
  try {
    return { shopId: shop.id, link: await passwordLink(email) };
  } catch {
    return { shopId: shop.id }; // the shop is saved; a link can be made from its page
  }
}

export async function newLoginLink(shopId: string): Promise<{ link?: string; error?: string }> {
  await requireAdmin();
  const db = supabaseAdmin();
  const { data: shop } = await db.from("shops").select("owner_id").eq("id", shopId).maybeSingle();
  if (!shop) return { error: "Shop not found." };
  const { data } = await db.auth.admin.getUserById(shop.owner_id);
  if (!data.user?.email) return { error: "This owner has no email." };
  try {
    return { link: await passwordLink(data.user.email) };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

/** Gives a shop 7 more free days, counted from today if its free plan is already over. */
export async function extendFree(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("shop_id"));
  const db = supabaseAdmin();
  const { data: shop } = await db.from("shops").select("billing_starts_on").eq("id", id).maybeSingle();
  if (!shop) return;
  // autopay is already approved with a fixed first charge: the shop would pay during its "free" days
  const { count } = await db.from("subscriptions").select("id", { count: "exact", head: true }).eq("shop_id", id).in("status", ["authenticated", "active", "pending"]);
  if (count) return;
  const today = istDate();
  const from = shop.billing_starts_on > today ? shop.billing_starts_on : today;
  await db.from("shops").update({ billing_starts_on: addDays(from, 7) }).eq("id", id);
  revalidatePath("/admin", "layout");
}
