import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { deleteFilesOf } from "@/lib/server-utils";
import { FILE_RETENTION_HOURS, UNPAID_EXPIRY_HOURS } from "@/lib/config";

export const maxDuration = 60;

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

  // Each round handles up to 500 of each kind; keep going until nothing is left or time is nearly up.
  const stopAt = Date.now() + 45_000;
  const total = { stale: 0, unpaid: 0, drafts: 0 };
  type Row = { id: string; shop_id: string };
  const cancel = async (rows: Row[]) => {
    for (let i = 0; i < rows.length; i += 200) {
      await db.from("orders").update({ status: "cancelled" }).in("id", rows.slice(i, i + 200).map((o) => o.id));
    }
  };
  for (let round = 0; round < 20 && Date.now() < stopAt; round++) {
    const [unpaid, unconfirmed] = await Promise.all([
      // never-paid online orders: cancel (row kept so a very late payment gets refunded automatically)
      db.from("orders").select("id,shop_id").eq("status", "awaiting_payment").lt("created_at", unpaidCutoff).limit(500),
      // UPI orders the shop never confirmed within the retention window: cancel so they leave the queue
      db
        .from("orders")
        .select("id,shop_id")
        .eq("payment_method", "upi")
        .in("payment_status", ["pending", "claimed"])
        .in("status", ["queued", "printing", "ready"])
        .lt("created_at", cutoff)
        .limit(500),
    ]);
    await cancel([...(unpaid.data ?? []), ...(unconfirmed.data ?? [])]);

    const [stale, drafts] = await Promise.all([
      // finished orders (including the ones just cancelled), or anything older than the retention window
      db
        .from("orders")
        .select("id,shop_id")
        .is("files_deleted_at", null)
        .neq("status", "draft")
        .or(`status.in.(completed,cancelled),created_at.lt.${cutoff}`)
        .limit(500),
      // abandoned drafts
      db.from("orders").select("id,shop_id").eq("status", "draft").lt("created_at", unpaidCutoff).limit(500),
    ]);
    const cleaned = await deleteFilesOf(stale.data ?? []);
    const emptied = await deleteFilesOf(drafts.data ?? []);
    for (let i = 0; i < emptied.length; i += 200) await db.from("orders").delete().in("id", emptied.slice(i, i + 200));

    total.unpaid += unpaid.data?.length ?? 0;
    total.stale += cleaned.length;
    total.drafts += emptied.length;
    const full = [unpaid, unconfirmed, stale, drafts].some((r) => (r.data?.length ?? 0) === 500);
    if (!full || !(cleaned.length + emptied.length)) break;
  }

  return NextResponse.json({ filesCleaned: total.stale, unpaidExpired: total.unpaid, draftsRemoved: total.drafts });
}
