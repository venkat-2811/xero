import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { deleteOrderFiles } from "@/lib/server-utils";
import { FILE_RETENTION_HOURS, UNPAID_EXPIRY_HOURS } from "@/lib/config";

// Runs on a schedule (see vercel.json). Deletes files of old orders that were never collected,
// drafts customers abandoned halfway, and online orders that were never paid.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const db = supabaseAdmin();
  const cutoff = new Date(Date.now() - FILE_RETENTION_HOURS * 3600_000).toISOString();
  const unpaidCutoff = new Date(Date.now() - UNPAID_EXPIRY_HOURS * 3600_000).toISOString();

  // never-paid online orders: cancel (row kept so a very late payment gets refunded automatically)
  const { data: unpaid } = await db
    .from("orders")
    .select("id,shop_id")
    .eq("status", "awaiting_payment")
    .lt("created_at", unpaidCutoff)
    .limit(500);
  for (const o of unpaid ?? []) {
    await db.from("orders").update({ status: "cancelled" }).eq("id", o.id);
    await deleteOrderFiles(o);
  }

  // UPI orders the shop never confirmed within the retention window: cancel so they leave the queue
  const { data: unconfirmed } = await db
    .from("orders")
    .select("id,shop_id")
    .eq("payment_method", "upi")
    .in("payment_status", ["pending", "claimed"])
    .in("status", ["queued", "printing", "ready"])
    .lt("created_at", cutoff)
    .limit(500);
  for (const o of unconfirmed ?? []) await db.from("orders").update({ status: "cancelled" }).eq("id", o.id);

  // finished orders, or anything older than the retention window
  const { data: stale } = await db
    .from("orders")
    .select("id,shop_id")
    .is("files_deleted_at", null)
    .neq("status", "draft")
    .or(`status.in.(completed,cancelled),created_at.lt.${cutoff}`)
    .limit(500);
  for (const o of stale ?? []) await deleteOrderFiles(o);

  // abandoned drafts
  const { data: drafts } = await db
    .from("orders")
    .select("id,shop_id")
    .eq("status", "draft")
    .lt("created_at", unpaidCutoff)
    .limit(500);
  for (const d of drafts ?? []) await deleteOrderFiles(d);
  if (drafts?.length) await db.from("orders").delete().in("id", drafts.map((d) => d.id));

  return NextResponse.json({
    filesCleaned: stale?.length ?? 0,
    unpaidExpired: unpaid?.length ?? 0,
    draftsRemoved: drafts?.length ?? 0,
  });
}
