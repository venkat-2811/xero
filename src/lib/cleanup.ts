import "server-only";
import { supabaseAdmin } from "./supabase/admin";
import { deleteFilesOf } from "./server-utils";
import { FILE_RETENTION_HOURS, READY_RETENTION_HOURS, UNPAID_EXPIRY_HOURS } from "./config";

/**
 * Deletes the files of finished and old orders, drafts customers abandoned halfway,
 * and closes orders that were never paid or never marked collected. Safe to run any time.
 */
export async function tidy() {
  const db = supabaseAdmin();
  const cutoff = new Date(Date.now() - FILE_RETENTION_HOURS * 3600_000).toISOString();
  const readyCutoff = new Date(Date.now() - READY_RETENTION_HOURS * 3600_000).toISOString();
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
      // UPI and cash orders the shop never confirmed within the retention window: cancel so they leave the queue
      db
        .from("orders")
        .select("id,shop_id")
        .in("payment_method", ["upi", "counter"])
        .in("payment_status", ["pending", "claimed"])
        .in("status", ["queued", "printing", "ready"])
        .lt("created_at", cutoff)
        .limit(500),
    ]);
    await cancel([...(unpaid.data ?? []), ...(unconfirmed.data ?? [])]);
    // ready for a whole day and paid: the customer took it and forgot to tap COLLECTED
    await db
      .from("orders")
      .update({ status: "completed", completed_at: new Date().toISOString() })
      .eq("status", "ready")
      .eq("payment_status", "paid")
      .lt("created_at", cutoff);

    const [stale, drafts] = await Promise.all([
      // finished orders (including the ones just closed), printed ones past their short wait, or anything older than the retention window
      db
        .from("orders")
        .select("id,shop_id")
        .is("files_deleted_at", null)
        .neq("status", "draft")
        .or(`status.in.(completed,cancelled),created_at.lt.${cutoff},and(status.eq.ready,ready_at.lt.${readyCutoff})`)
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

  return { filesCleaned: total.stale, unpaidExpired: total.unpaid, draftsRemoved: total.drafts };
}
