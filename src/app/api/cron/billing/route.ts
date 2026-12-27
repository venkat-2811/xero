import { NextResponse } from "next/server";
import { generateBills } from "@/lib/billing";

export const maxDuration = 60;

// Runs daily (vercel.json). On Mondays it creates last week's 5% bills; on the 1st, last month's ₹1,999 bills.
// Every run also retries missing payment links and catches payments a webhook may have missed.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await generateBills());
}
