import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { checkOpenInvoices } from "@/lib/billing";

// Called when the owner opens the billing page or comes back from paying.
export async function POST() {
  const sb = await supabaseServer();
  const { data: open } = await sb.from("invoices").select("id,razorpay_link_id").eq("status", "open"); // RLS
  await checkOpenInvoices(open ?? []);
  return NextResponse.json({ ok: true });
}
