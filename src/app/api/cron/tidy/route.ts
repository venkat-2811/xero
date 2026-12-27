import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { tidy } from "@/lib/cleanup";

export const maxDuration = 60;

// Called every 30 minutes by the database's own scheduler. It needs no password: it only deletes what is
// already due, tells the caller nothing, and runs at most once in 20 minutes however often it's called.
export async function POST() {
  const { data: mine } = await supabaseAdmin().rpc("claim_run", { p_name: "tidy", p_seconds: 1200 });
  if (mine) await tidy();
  return NextResponse.json({ ok: true });
}
