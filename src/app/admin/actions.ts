"use server";

import { revalidatePath } from "next/cache";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/admin-data";
import { ensurePaymentLink, generateBills, markInvoicePaid } from "@/lib/billing";
import { payShopForOrder } from "@/lib/server-utils";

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
