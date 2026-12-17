import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { Logo } from "@/components/Logo";
import { rupees } from "@/lib/pricing";
import { istToday } from "@/lib/data";
import { payoutMode, razorpayConfigured } from "@/lib/razorpay";
import { payShopForOrder } from "@/lib/server-utils";
import { generateBills, invoiceLabel, markInvoicePaid } from "@/lib/billing";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin", robots: { index: false } };

// Xero team only. Add your login email to ADMIN_EMAILS (comma-separated) in the environment.
async function requireAdmin() {
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  const admins = (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (!data.user?.email || !admins.includes(data.user.email.toLowerCase())) notFound();
}

async function linkAccount(formData: FormData) {
  "use server";
  await requireAdmin();
  const shopId = String(formData.get("shop_id"));
  const acc = String(formData.get("account") ?? "").trim();
  if (acc && !/^acc_[A-Za-z0-9]{6,30}$/.test(acc)) return;
  await supabaseAdmin().from("shops").update({ razorpay_account_id: acc || null }).eq("id", shopId);
  revalidatePath("/admin");
}

async function runBilling() {
  "use server";
  await requireAdmin();
  await generateBills();
  revalidatePath("/admin");
}

async function settleInvoice(formData: FormData) {
  "use server";
  await requireAdmin();
  const id = String(formData.get("invoice_id"));
  if (formData.get("action") === "waive") {
    await supabaseAdmin().from("invoices").update({ status: "waived", note: "Waived by Xero" }).eq("id", id).eq("status", "open");
  } else {
    await markInvoicePaid(id, null, "Paid directly to Xero (marked by admin)");
  }
  revalidatePath("/admin");
}

async function retryPayout(formData: FormData) {
  "use server";
  await requireAdmin();
  await payShopForOrder(String(formData.get("order_id")));
  revalidatePath("/admin");
}

export default async function AdminPage() {
  await requireAdmin();
  const db = supabaseAdmin();
  const [{ data: shops }, { data: paid }, { data: failedPayouts }, { data: bills }] = await Promise.all([
    db.from("shops").select("id,name,area,owner_name,phone,razorpay_account_id,created_at,is_open").order("created_at", { ascending: false }),
    db
      .from("orders")
      .select("shop_id,total,commission,payment_method,paid_at")
      .eq("payment_status", "paid")
      .gte("paid_at", `${istToday()}T00:00:00+05:30`),
    db
      .from("orders")
      .select("id,shop_id,customer_name,shop_amount,payout_status,completed_at")
      .in("payout_status", ["failed", "reversed", "rejected"])
      .order("completed_at", { ascending: false })
      .limit(50),
    db.from("invoices").select("*").in("status", ["open", "paid"]).order("created_at", { ascending: false }).limit(100),
  ]);
  const openBills = (bills ?? []).filter((b) => b.status === "open");
  const owed = openBills.reduce((a, b) => a + Number(b.amount), 0);
  const collected = (bills ?? []).filter((b) => b.status === "paid").reduce((a, b) => a + Number(b.amount), 0);
  const shopName = (id: string) => shops?.find((s) => s.id === id)?.name ?? "—";
  const gmv = (paid ?? []).reduce((a, o) => a + Number(o.total), 0);
  const fee = (paid ?? []).reduce((a, o) => a + Number(o.commission), 0);

  return (
    <main className="min-h-dvh bg-paper">
      <header className="bg-white border-b border-line">
        <div className="mx-auto max-w-5xl px-4 h-14 flex items-center justify-between">
          <Logo size={26} tag="admin" />
          <span className={`pill ${razorpayConfigured() ? "bg-mint text-brand-dark" : "bg-warn-bg text-warn"}`}>
            {razorpayConfigured() ? `Razorpay connected · ${payoutMode()} mode` : "Razorpay not configured (pilot mode)"}
          </span>
        </div>
      </header>
      <div className="mx-auto max-w-5xl px-4 py-6 space-y-5">
        <div className="grid grid-cols-3 gap-3">
          {[
            ["Shops", String(shops?.length ?? 0)],
            ["Paid today (all shops)", rupees(Math.round(gmv))],
            ["Xero fee today", rupees(Math.round(fee * 100) / 100)],
          ].map(([l, v]) => (
            <div key={l} className="card p-4">
              <p className="text-xs text-muted">{l}</p>
              <p className="font-display text-2xl font-bold">{v}</p>
            </div>
          ))}
        </div>

        <section className="card overflow-hidden">
          <div className="p-4 border-b border-line flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold">Shop bills</h2>
              <p className="text-sm text-muted">
                Unpaid: <b className="text-ink">{rupees(owed)}</b> · Collected (recent): <b className="text-ink">{rupees(collected)}</b>
              </p>
            </div>
            <form action={runBilling}>
              <button className="btn-ghost h-9 text-sm">Run billing now</button>
            </form>
          </div>
          {openBills.length === 0 ? (
            <p className="p-4 text-sm text-muted">No unpaid bills.</p>
          ) : (
            <ul className="divide-y divide-line">
              {openBills.map((b) => {
                const late = b.due_at && new Date(b.due_at) < new Date();
                return (
                  <li key={b.id} className="p-4 flex flex-wrap items-center gap-3 text-sm">
                    <span className="flex-1 min-w-[240px]">
                      <b>{shopName(b.shop_id)}</b> · {invoiceLabel(b)} · <b>{rupees(b.amount)}</b>{" "}
                      {late ? (
                        <span className="pill bg-[#fef2f2] text-danger">Overdue · paused</span>
                      ) : (
                        <span className="pill bg-warn-bg text-warn">Due</span>
                      )}
                    </span>
                    <form action={settleInvoice} className="flex gap-2">
                      <input type="hidden" name="invoice_id" value={b.id} />
                      <button name="action" value="paid" className="btn-dark h-9 text-sm">
                        Mark paid
                      </button>
                      <button name="action" value="waive" className="btn-ghost h-9 text-sm">
                        Waive
                      </button>
                    </form>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {!!failedPayouts?.length && (
          <section className="card overflow-hidden border-danger/30">
            <h2 className="p-4 border-b border-line font-semibold text-danger">Payouts to retry</h2>
            <ul className="divide-y divide-line">
              {failedPayouts.map((o) => (
                <li key={o.id} className="p-4 flex items-center justify-between gap-3 text-sm">
                  <span>
                    {shopName(o.shop_id)} · {o.customer_name} · <b>{rupees(o.shop_amount)}</b> · {o.payout_status}
                  </span>
                  <form action={retryPayout}>
                    <input type="hidden" name="order_id" value={o.id} />
                    <button className="btn-dark h-9 text-sm">Retry</button>
                  </form>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="card overflow-hidden">
          <div className="p-4 border-b border-line">
            <h1 className="font-semibold">Shops · payout accounts</h1>
            <p className="text-sm text-muted">
              Route mode: create a linked account for the shop in Razorpay Dashboard → Route → Accounts (their bank + PAN),
              then paste its <code>acc_…</code> id here. Payouts mode doesn&apos;t need this — the shop&apos;s UPI ID is used.
            </p>
          </div>
          <ul className="divide-y divide-line">
            {(shops ?? []).map((s) => (
              <li key={s.id} className="p-4 grid sm:grid-cols-[1fr_auto] gap-3 items-center">
                <div>
                  <p className="font-medium">
                    {s.name} <span className="text-muted font-normal">· {s.area}</span>
                  </p>
                  <p className="text-sm text-muted">
                    {s.owner_name} · {s.phone} · joined {new Date(s.created_at).toLocaleDateString("en-IN")}
                  </p>
                </div>
                <form action={linkAccount} className="flex gap-2">
                  <input type="hidden" name="shop_id" value={s.id} />
                  <input
                    name="account"
                    defaultValue={s.razorpay_account_id ?? ""}
                    placeholder="acc_XXXXXXXXXXXX"
                    className="input h-10 w-52 text-sm font-mono"
                  />
                  <button className={s.razorpay_account_id ? "btn-ghost h-10" : "btn-dark h-10"}>Save</button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
