import "server-only";
import { notFound, redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { supabaseServer } from "./supabase/server";
import { supabaseAdmin } from "./supabase/admin";
import { addDays, freeDaysLeft, istDate, istStart, mondayOf, planOn, type PlanPeriod } from "./billing-shared";
import { round2 } from "./pricing";
import { fetchAll } from "./parallel";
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
  razorpay_subscription_id?: string | null;
  paid_at: string | null;
  note: string | null;
  created_at: string;
};

type ShopNumbers = {
  shop_id: string;
  orders: number;
  printed_orders: number;
  pages: number;
  order_value: number;
  active_now: number;
  cancelled: number;
  week_fee: number;
  cash_orders: number;
  online_orders: number;
  last_order_at: string | null;
};
type Numbers = {
  shops: ShopNumbers[];
  days: { day: string; orders: number; value: number; pages: number }[];
  priced: string[];
} & Record<"orders_1" | "orders_7" | "orders_30" | "pages_1" | "pages_30" | "value_1" | "value_30", number>;

/**
 * Loads what the admin screens need. Order numbers are added up inside the database;
 * only the latest few orders are fetched one by one, for the tables.
 */
export async function loadAdminData(opts: { shopId?: string; latest?: number } = {}) {
  const db = supabaseAdmin();
  const { shopId, latest = 0 } = opts;

  let latestQ = db
    .from("orders")
    .select(
      "id,shop_id,status,total,commission,payment_method,payment_status,source,customer_name,customer_phone,billable_at,submitted_at,created_at,order_items(kind,printed_pages,copies)"
    )
    .not("status", "in", "(draft,awaiting_payment)")
    .order("submitted_at", { ascending: false, nullsFirst: false })
    .limit(Math.max(1, latest));
  if (shopId) latestQ = latestQ.eq("shop_id", shopId);

  const [shops, invoices, periods, numbers, recent] = await Promise.all([
    fetchAll<AShop>((a, b) => {
      const q = db.from("shops").select("*").order("created_at", { ascending: false }).order("id").range(a, b);
      return shopId ? q.eq("id", shopId) : q;
    }),
    fetchAll<AInvoice>((a, b) => {
      const q = db.from("invoices").select("*").order("period_start", { ascending: false }).order("id").range(a, b);
      return shopId ? q.eq("shop_id", shopId) : q;
    }),
    fetchAll<PlanPeriod>((a, b) => {
      const q = db.from("plan_periods").select("shop_id,plan,starts_on").order("shop_id").order("starts_on").range(a, b);
      return shopId ? q.eq("shop_id", shopId) : q;
    }),
    db.rpc("admin_numbers", { p_week: istStart(mondayOf(istDate())), p_shop: shopId ?? null }),
    latest ? latestQ : Promise.resolve({ data: [], error: null }),
  ]);
  if (numbers.error) throw new Error(numbers.error.message);
  if (recent.error) throw new Error(recent.error.message);
  const n = numbers.data as Numbers;

  type RecentRow = Omit<AOrder, "pages" | "files" | "services"> & {
    order_items: { kind: string; printed_pages: number | null; copies: number }[];
  };
  return {
    numbers: n,
    /** shops that have set at least one print price */
    pricedShops: new Set(n.priced),
    shops,
    /** the latest few orders only; totals are in `numbers` */
    orders: ((recent.data ?? []) as unknown as RecentRow[]).map(({ order_items, ...o }): AOrder => {
      const files = order_items.filter((i) => i.kind === "file");
      return {
        ...o,
        total: Number(o.total),
        commission: Number(o.commission),
        files: files.length,
        pages: files.reduce((a, i) => a + (i.printed_pages ?? 0) * i.copies, 0),
        services: order_items.length - files.length,
      };
    }),
    invoices: invoices.map((i) => ({
      ...i,
      fee: Number(i.fee),
      amount: Number(i.amount),
      order_value: Number(i.order_value),
      carried_in: Number(i.carried_in),
    })),
    periods,
  };
}

/* ---------------- per-shop numbers ---------------- */

export type ShopStats = {
  shop: AShop;
  plan: Plan | null;
  pendingPlan: { plan: Plan; starts_on: string } | null;
  freeLeft: number; // days left on the free plan, 0 once it is over
  status: "open" | "closed" | "paused";
  noPlan: boolean; // free week over and no plan chosen: new orders are off
  orders: number;
  printedOrders: number;
  cashOrders: number;
  onlineOrders: number;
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
  const now = Date.now();
  const numbersOf = new Map(data.numbers.shops.map((x) => [x.shop_id, x]));
  const invoicesOf = new Map<string, AInvoice[]>();
  for (const i of data.invoices) invoicesOf.set(i.shop_id, [...(invoicesOf.get(i.shop_id) ?? []), i]);
  const periodsOf = new Map<string, PlanPeriod[]>();
  for (const p of data.periods) periodsOf.set(p.shop_id, [...(periodsOf.get(p.shop_id) ?? []), p]);

  return data.shops.map((shop) => {
    const x = numbersOf.get(shop.id);
    const inv = invoicesOf.get(shop.id) ?? [];
    const periods = periodsOf.get(shop.id) ?? [];
    const open = inv.filter((i) => i.status === "open");
    const overdue = open.filter((i) => i.due_at && new Date(i.due_at).getTime() < now);
    const pending = periods.find((p) => p.starts_on > today);
    const plan = planOn(periods, today);
    const noPlan = !periods.length && freeDaysLeft(shop.billing_starts_on, today) === 0;
    return {
      noPlan,
      shop,
      plan,
      freeLeft: freeDaysLeft(shop.billing_starts_on, today),
      pendingPlan: pending ? { plan: pending.plan, starts_on: pending.starts_on } : null,
      status: overdue.length || noPlan ? "paused" : shop.is_open ? "open" : "closed",
      orders: x?.orders ?? 0,
      printedOrders: x?.printed_orders ?? 0,
      cashOrders: x?.cash_orders ?? 0,
      onlineOrders: x?.online_orders ?? 0,
      pages: x?.pages ?? 0,
      orderValue: round2(x?.order_value ?? 0),
      activeNow: x?.active_now ?? 0,
      cancelled: x?.cancelled ?? 0,
      unbilledFee: plan === "commission" ? round2(x?.week_fee ?? 0) : 0,
      billed: round2(inv.filter((i) => i.status !== "carried").reduce((a, i) => a + i.fee, 0)),
      paidToXero: round2(inv.filter((i) => i.status === "paid").reduce((a, i) => a + i.amount, 0)),
      pending: round2(open.reduce((a, i) => a + i.amount, 0)),
      overdue: round2(overdue.reduce((a, i) => a + i.amount, 0)),
      lastOrderAt: x?.last_order_at ?? null,
    };
  });
}

/** Orders and order value per day (India time) for charts. */
export function dailySeries(data: Awaited<ReturnType<typeof loadAdminData>>, days: number) {
  const today = istDate();
  const byDay = new Map(data.numbers.days.map((d) => [d.day, d]));
  return Array.from({ length: days }, (_, i) => {
    const day = addDays(today, i - days + 1);
    return byDay.get(day) ?? { day, orders: 0, value: 0, pages: 0 };
  });
}

/** Every login account (Supabase hands them out 1000 at a time). */
export async function loadAccounts() {
  const all: User[] = [];
  try {
    for (let page = 1; page <= 50; page++) {
      const { data } = await supabaseAdmin().auth.admin.listUsers({ page, perPage: 1000 });
      all.push(...(data?.users ?? []));
      if ((data?.users ?? []).length < 1000) break;
    }
  } catch {}
  return all;
}

/** Login email of every shop owner, by user id. */
export async function loadOwnerEmails() {
  return new Map((await loadAccounts()).map((u) => [u.id, { email: u.email ?? "", lastLogin: u.last_sign_in_at ?? null }]));
}

/** One owner's login, without loading everybody. */
export async function loadOwner(id: string) {
  const { data } = await supabaseAdmin().auth.admin.getUserById(id);
  return data?.user ? { email: data.user.email ?? "", lastLogin: data.user.last_sign_in_at ?? null } : null;
}

/** Accounts that signed up but never created a shop (leads, or bots). */
export function leadsFrom(accounts: User[], shopOwnerIds: Set<string>) {
  return accounts
    .filter((u) => !shopOwnerIds.has(u.id))
    .map((u) => ({ id: u.id, email: u.email ?? "", confirmed: !!u.email_confirmed_at, created_at: u.created_at }))
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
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
