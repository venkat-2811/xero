// Billing helpers that are safe to use in both the browser and the server.
import { MONTHLY_PLAN_PRICE, type Plan } from "./config";

const IST = "Asia/Kolkata";
export const istDate = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: IST }).format(d);
export const istStart = (ymd: string) => `${ymd}T00:00:00+05:30`;
export function addDays(ymd: string, n: number) {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** Monday of the week containing ymd. */
export function mondayOf(ymd: string) {
  const dow = new Date(`${ymd}T12:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(ymd, -((dow + 6) % 7));
}
export const firstOfMonth = (ymd: string) => ymd.slice(0, 8) + "01";
export function firstOfNextMonth(ymd: string) {
  const [y, m] = ymd.split("-").map(Number);
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
}
export const lastOfMonth = (ymd: string) => addDays(firstOfNextMonth(ymd), -1);
export const daysInMonth = (ymd: string) => Number(lastOfMonth(ymd).slice(8));

/** Days left on the free plan, counting today. 0 once billing has started. */
export function freeDaysLeft(billingStartsOn: string, today = istDate()) {
  if (billingStartsOn <= today) return 0;
  return Math.round((Date.parse(billingStartsOn) - Date.parse(today)) / 86400000);
}

export type PlanPeriod = { shop_id: string; plan: Plan; starts_on: string };

/** The plan a shop was on for a given day (null if the shop didn't exist yet). */
export function planOn(periods: PlanPeriod[], ymd: string): Plan | null {
  let plan: Plan | null = null;
  for (const p of [...periods].sort((a, b) => (a.starts_on < b.starts_on ? -1 : 1))) {
    if (p.starts_on <= ymd) plan = p.plan;
  }
  return plan;
}

export function fmtDate(ymd: string, opts: Intl.DateTimeFormatOptions) {
  return new Date(`${ymd}T12:00:00+05:30`).toLocaleDateString("en-IN", { timeZone: IST, ...opts });
}

export function invoiceLabel(inv: { plan: Plan; period_start: string; period_end: string; razorpay_subscription_id?: string | null }) {
  if (inv.razorpay_subscription_id) {
    return `Monthly plan, autopay · ${fmtDate(inv.period_start, { day: "numeric", month: "short" })} – ${fmtDate(inv.period_end, { day: "numeric", month: "short" })}`;
  }
  return inv.plan === "monthly"
    ? `₹${MONTHLY_PLAN_PRICE}/month plan · ${fmtDate(inv.period_start, { month: "long", year: "numeric" })}`
    : `5% fee · ${fmtDate(inv.period_start, { day: "numeric", month: "short" })} – ${fmtDate(inv.period_end, { day: "numeric", month: "short" })}`;
}

export const PLAN_NAME: Record<Plan, string> = { commission: "5% per order", monthly: `₹${MONTHLY_PLAN_PRICE} per month` };
