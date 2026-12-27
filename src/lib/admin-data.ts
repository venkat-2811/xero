import "server-only";
import { notFound, redirect } from "next/navigation";
import { supabaseServer } from "./supabase/server";
import { supabaseAdmin } from "./supabase/admin";
import { addDays, freeDaysLeft, istDate, istStart, mondayOf, planOn, type PlanPeriod } from "./billing-shared";
import { round2 } from "./pricing";
import type { Plan } from "./config";

/* ---------------- access ---------------- */

export function isAdminEmail(email: string | null | undefined) {
  const admins = (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return !!email && admins.includes(email.toLowerCase());
}

/**
 * Admin access needs all three: logged in, email listed in ADMIN_EMAILS, and a session verified with a
 * 6-digit authenticator code (Supabase TOTP, "aal2"). Pass { mfa: false } only for the verify page itself.
 */
export async function requireAdmin(opts: { mfa?: boolean } = {}) {
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  if (!data.user) notFound();
  if (!isAdminEmail(data.user.email)) notFound();
  if (opts.mfa !== false) {
    const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.currentLevel !== "aal2") redirect("/admin/verify");
  }
  return data.user.email!;
}

/* ---------------- raw data ---------------- */

export type AShop = {
  id: string;
  owner_id: string;
  slug: string;
  name: string;
  owner_name: string;
  phone: string;
  upi_id: string | null;
  address: string;
  area: string | null;
  city: string;
  lat: number | null;
  lng: number | null;
  hours: string | null;
  is_open: boolean;
  accepts_counter: boolean;
  accepts_remote: boolean;
  razorpay_account_id: string | null;
  created_at: string;
  billing_starts_on: string;
};
export type AOrder = {
  id: string;
  shop_id: string;
  status: string;
  total: number;
  commission: number;
  payment_method: string;
  payment_status: string;
  source: string;
  customer_name: string | null;
  customer_phone: string | null;
  billable_at: string | null;
  submitted_at: string | null;
  created_at: string;
  pages: number;
  files: number;
  services: number;
};
export type AInvoice = {
  id: string;
  shop_id: string;
  plan: Plan;
  period_start: string;
  period_end: string;
  orders_count: number;
  order_value: number;
  fee: number;
  carried_in: number;
  amount: number;
  status: "open" | "paid" | "carried" | "waived";
  rolled_into: string | null;
  due_at: string | null;
  razorpay_link_url: string | null;
  paid_at: string | null;
  note: string | null;
  created_at: string;
};

async function chunked<T>(ids: string[], fn: (part: string[]) => Promise<T[]>) {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += 300) out.push(...(await fn(ids.slice(i, i + 300))));
  return out;
}

/** Loads everything the admin screens need. Fine for hundreds of shops; move to SQL views when it grows. */
export async function loadAdminData(opts: { since: string | null; shopId?: string }) {
  const db = supabaseAdmin();

  let shopQ = db.from("shops").select("*").order("created_at", { ascending: false });
  if (opts.shopId) shopQ = shopQ.eq("id", opts.shopId);

  let orderQ = db
    .from("orders")
    .select(
      "id,shop_id,status,total,commission,payment_method,payment_status,source,customer_name,customer_phone,billable_at,submitted_at,created_at"
    )
    .not("status", "in", "(draft,awaiting_payment)")
    .order("submitted_at", { ascending: false })
    .limit(20000);
  if (opts.since) orderQ = orderQ.gte("submitted_at", istStart(opts.since));
  if (opts.shopId) orderQ = orderQ.eq("shop_id", opts.shopId);

  let invQ = db.from("invoices").select("*").order("period_start", { ascending: false }).limit(5000);
  if (opts.shopId) invQ = invQ.eq("shop_id", opts.shopId);

  let planQ = db.from("plan_periods").select("shop_id,plan,starts_on");
  if (opts.shopId) planQ = planQ.eq("shop_id", opts.shopId);

  const [{ data: shops }, { data: orders }, { data: invoices }, { data: periods }] = await Promise.all([
    shopQ,
    orderQ,
    invQ,
    planQ,
  ]);

  const orderRows = (orders ?? []) as Omit<AOrder, "pages" | "files" | "services">[];
  const items = await chunked(
    orderRows.map((o) => o.id),
    async (part) =>
      ((await db.from("order_items").select("order_id,kind,printed_pages,copies").in("order_id", part)).data ?? []) as {
        order_id: string;
        kind: string;
        printed_pages: number | null;
        copies: number;
      }[]
  );
  const byOrder = new Map<string, { pages: number; files: number; services: number }>();
  for (const it of items) {
    const v = byOrder.get(it.order_id) ?? { pages: 0, files: 0, services: 0 };
    if (it.kind === "file") {
      v.files++;
      v.pages += (it.printed_pages ?? 0) * it.copies;
    } else v.services++;
    byOrder.set(it.order_id, v);
  }

  const { data: priced } = await db.from("services").select("shop_id").eq("category", "print").eq("is_active", true).limit(20000);

  return {
    /** shops that have set at least one print price */
    pricedShops: new Set((priced ?? []).map((p) => p.shop_id as string)),
    shops: (shops ?? []) as AShop[],
    orders: orderRows.map((o) => ({
      ...o,
      total: Number(o.total),
      commission: Number(o.commission),
      ...(byOrder.get(o.id) ?? { pages: 0, files: 0, services: 0 }),
    })) as AOrder[],
    invoices: ((invoices ?? []) as AInvoice[]).map((i) => ({
      ...i,
      fee: Number(i.fee),
      amount: Number(i.amount),
      order_value: Number(i.order_value),
      carried_in: Number(i.carried_in),
    })),
    periods: (periods ?? []) as PlanPeriod[],
  };
}

/* ---------------- per-shop numbers ---------------- */

export type ShopStats = {
  shop: AShop;
  plan: Plan | null;
  pendingPlan: { plan: Plan; starts_on: string } | null;
  freeLeft: number; // days left on the free plan, 0 once it is over
  status: "open" | "closed" | "paused";
  orders: number;
  printedOrders: number;
  pages: number;
  orderValue: number; // value of orders printed / handed over through Xero
  activeNow: number;
  cancelled: number;
  unbilledFee: number; // 5% fees since Monday, not yet on a bill
  billed: number;
  paidToXero: number;
  pending: number;
  overdue: number;
  lastOrderAt: string | null;
};

export function computeShopStats(data: Awaited<ReturnType<typeof loadAdminData>>): ShopStats[] {
  const today = istDate();
  const weekStartIso = istStart(mondayOf(today));
  const now = Date.now();
  return data.shops.map((shop) => {
    const orders = data.orders.filter((o) => o.shop_id === shop.id);
    const printed = orders.filter((o) => o.billable_at && o.payment_status !== "refunded");
    const inv = data.invoices.filter((i) => i.shop_id === shop.id);
    const periods = data.periods.filter((p) => p.shop_id === shop.id);
    const open = inv.filter((i) => i.status === "open");
    const overdue = open.filter((i) => i.due_at && new Date(i.due_at).getTime() < now);
    const pending = periods.find((p) => p.starts_on > today);
    const plan = planOn(periods, today);
    return {
      shop,
      plan,
      freeLeft: freeDaysLeft(shop.billing_starts_on, today),
      pendingPlan: pending ? { plan: pending.plan, starts_on: pending.starts_on } : null,
      status: overdue.length ? "paused" : shop.is_open ? "open" : "closed",
      orders: orders.length,
      printedOrders: printed.length,
      pages: printed.reduce((a, o) => a + o.pages, 0),
      orderValue: round2(printed.reduce((a, o) => a + o.total, 0)),
      activeNow: orders.filter((o) => ["queued", "printing", "ready"].includes(o.status)).length,
      cancelled: orders.filter((o) => o.status === "cancelled").length,
      unbilledFee:
        plan === "commission"
          ? round2(
              printed
                .filter((o) => o.billable_at! >= weekStartIso && o.payment_method !== "online")
                .reduce((a, o) => a + o.commission, 0)
            )
          : 0,
      billed: round2(inv.filter((i) => i.status !== "carried").reduce((a, i) => a + i.fee, 0)),
      paidToXero: round2(inv.filter((i) => i.status === "paid").reduce((a, i) => a + i.amount, 0)),
      pending: round2(open.reduce((a, i) => a + i.amount, 0)),
      overdue: round2(overdue.reduce((a, i) => a + i.amount, 0)),
      lastOrderAt: orders[0]?.submitted_at ?? null,
    };
  });
}

/* ---------------- whole-platform numbers ---------------- */

export function computeTotals(data: Awaited<ReturnType<typeof loadAdminData>>, since: string | null) {
  const stats = computeShopStats(data);
  const sinceIso = since ? istStart(since) : null;
  const inRange = (iso: string | null) => !!iso && (!sinceIso || iso >= sinceIso);
  const printed = data.orders.filter((o) => o.billable_at && o.payment_status !== "refunded");
  const paidInv = data.invoices.filter((i) => i.status === "paid" && inRange(i.paid_at));
  const now = Date.now();
  return {
    shops: data.shops.length,
    shopsNew: data.shops.filter((s) => inRange(s.created_at)).length,
    shopsOpen: stats.filter((s) => s.status === "open").length,
    shopsPaused: stats.filter((s) => s.status === "paused").length,
    onMonthly: stats.filter((s) => s.plan === "monthly").length,
    orders: data.orders.length,
    printedOrders: printed.length,
    pages: printed.reduce((a, o) => a + o.pages, 0),
    orderValue: round2(printed.reduce((a, o) => a + o.total, 0)),
    activeNow: data.orders.filter((o) => ["queued", "printing", "ready"].includes(o.status)).length,
    cancelled: data.orders.filter((o) => o.status === "cancelled").length,
    walkin: data.orders.filter((o) => o.source === "walkin").length,
    remote: data.orders.filter((o) => o.source === "remote").length,
    collected: round2(paidInv.reduce((a, i) => a + i.amount, 0)),
    pending: round2(data.invoices.filter((i) => i.status === "open").reduce((a, i) => a + i.amount, 0)),
    overdue: round2(
      data.invoices
        .filter((i) => i.status === "open" && i.due_at && new Date(i.due_at).getTime() < now)
        .reduce((a, i) => a + i.amount, 0)
    ),
    unbilled: round2(stats.reduce((a, s) => a + s.unbilledFee, 0)),
    stats,
  };
}

/** Orders and order value per day (India time) for charts. */
export function dailySeries(orders: AOrder[], days: number) {
  const today = istDate();
  const out: { day: string; orders: number; value: number; pages: number }[] = [];
  for (let i = days - 1; i >= 0; i--) out.push({ day: addDays(today, -i), orders: 0, value: 0, pages: 0 });
  for (const o of orders) {
    if (!o.submitted_at) continue;
    const d = istDate(new Date(o.submitted_at));
    const b = out.find((x) => x.day === d);
    if (b) {
      b.orders++;
      if (o.billable_at) {
        b.value += o.total;
        b.pages += o.pages;
      }
    }
  }
  return out;
}

/** Login email of every shop owner, by user id. */
export async function loadOwnerEmails() {
  const map = new Map<string, { email: string; lastLogin: string | null }>();
  try {
    const { data } = await supabaseAdmin().auth.admin.listUsers({ perPage: 1000 });
    for (const u of data?.users ?? []) map.set(u.id, { email: u.email ?? "", lastLogin: u.last_sign_in_at ?? null });
  } catch {}
  return map;
}

/** Accounts that signed up but never created a shop (leads, or bots). */
export async function loadLeads(shopOwnerIds: Set<string>) {
  try {
    const { data } = await supabaseAdmin().auth.admin.listUsers({ perPage: 1000 });
    return (data?.users ?? [])
      .filter((u) => !shopOwnerIds.has(u.id))
      .map((u) => ({ id: u.id, email: u.email ?? "", confirmed: !!u.email_confirmed_at, created_at: u.created_at }))
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  } catch {
    return [];
  }
}

export const fmtWhen = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
      })
    : "—";
