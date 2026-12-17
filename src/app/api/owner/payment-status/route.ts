import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { onlineAvailable } from "@/lib/server-utils";
import { payoutMode } from "@/lib/razorpay";

export const dynamic = "force-dynamic";

export async function GET() {
  const sb = await supabaseServer();
  const { data: shop } = await sb.from("shops").select("razorpay_account_id,upi_id").maybeSingle();
  if (!shop) return NextResponse.json({ online: false, mode: payoutMode() });
  return NextResponse.json({ online: onlineAvailable(shop), mode: payoutMode() });
}
