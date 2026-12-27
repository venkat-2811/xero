import "server-only";
import { createHmac, timingSafeEqual } from "crypto";

// Minimal Razorpay client (Orders + Route transfers + Refunds). Docs: https://razorpay.com/docs/api/

const KEY_ID = process.env.RAZORPAY_KEY_ID ?? "";
const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET ?? "";

export const razorpayConfigured = () => !!(KEY_ID && KEY_SECRET);

/**
 * How the shop gets its share of online payments:
 *  - "route":   Razorpay splits each payment and settles the shop's share to its linked account (recommended)
 *  - "payouts": Xero receives the full amount and sends the shop's share to its UPI ID via RazorpayX
 */
export const payoutMode = (): "route" | "payouts" => (process.env.XERO_PAYOUT_MODE === "payouts" ? "payouts" : "route");
export const payoutsConfigured = () => razorpayConfigured() && !!process.env.RAZORPAYX_ACCOUNT_NUMBER;
export const razorpayKeyId = () => KEY_ID;

async function call<T>(method: "GET" | "POST", path: string, body?: unknown, extraHeaders?: Record<string, string>): Promise<T> {
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    method,
    headers: {
      Authorization: "Basic " + Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString("base64"),
      "Content-Type": "application/json",
      ...extraHeaders,
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Razorpay ${path}: ${json?.error?.description ?? res.status}`);
  return json as T;
}

const paise = (rupees: number) => Math.round(rupees * 100);

/**
 * Creates a Razorpay order. With a shopAccountId (Route), the shop's share is transferred
 * to its linked account automatically once paid. Without it, Xero receives the full amount.
 */
export function createOrder(opts: {
  total: number;
  shopAmount: number;
  shopAccountId?: string | null;
  receipt: string;
  notes: Record<string, string>;
}) {
  return call<{ id: string; amount: number; currency: string }>("POST", "/orders", {
    amount: paise(opts.total),
    currency: "INR",
    receipt: opts.receipt.slice(0, 40),
    notes: opts.notes,
    ...(opts.shopAccountId
      ? {
          transfers: [
            {
              account: opts.shopAccountId,
              amount: paise(opts.shopAmount),
              currency: "INR",
              notes: opts.notes,
              on_hold: false,
            },
          ],
        }
      : {}),
  });
}

/* ---------- RazorpayX payouts (payouts mode) ---------- */

export function createContact(name: string, referenceId: string, phone?: string) {
  return call<{ id: string }>("POST", "/contacts", {
    name: name.slice(0, 50),
    type: "vendor",
    reference_id: referenceId.slice(0, 40),
    ...(phone ? { contact: phone } : {}),
  });
}

export function createVpaFundAccount(contactId: string, vpa: string) {
  return call<{ id: string }>("POST", "/fund_accounts", {
    contact_id: contactId,
    account_type: "vpa",
    vpa: { address: vpa },
  });
}

/** Sends money from Xero's RazorpayX balance to the shop's UPI ID. Idempotent per order. */
export function createUpiPayout(opts: { fundAccountId: string; amount: number; orderId: string; narration: string }) {
  return call<{ id: string; status: string }>(
    "POST",
    "/payouts",
    {
      account_number: process.env.RAZORPAYX_ACCOUNT_NUMBER,
      fund_account_id: opts.fundAccountId,
      amount: paise(opts.amount),
      currency: "INR",
      mode: "UPI",
      purpose: "payout",
      queue_if_low_balance: true,
      reference_id: opts.orderId.slice(0, 40),
      narration: opts.narration.replace(/[^A-Za-z0-9 ]/g, "").slice(0, 30) || "Xero payout",
    },
    { "X-Payout-Idempotency": `xero-${opts.orderId}` }
  );
}

/** Full refund. In Route mode it also pulls back the shop's transfer. */
export function refundPayment(paymentId: string) {
  return call<{ id: string }>("POST", `/payments/${paymentId}/refund`, payoutMode() === "route" ? { reverse_all: 1 } : {});
}

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Checks the signature Razorpay Checkout returns after a successful payment. */
export function verifyCheckoutSignature(orderId: string, paymentId: string, signature: string) {
  const expected = createHmac("sha256", KEY_SECRET).update(`${orderId}|${paymentId}`).digest("hex");
  return safeEqual(expected, signature);
}

/** Accepts webhooks signed with either the Payments or the RazorpayX webhook secret. */
export function verifyWebhookSignature(rawBody: string, signature: string) {
  const secrets = [process.env.RAZORPAY_WEBHOOK_SECRET, process.env.RAZORPAYX_WEBHOOK_SECRET].filter(Boolean) as string[];
  return secrets.some((secret) =>
    safeEqual(createHmac("sha256", secret).update(rawBody).digest("hex"), signature)
  );
}

/* ---------- Payment Links (shop bills to Xero) ---------- */

export function createPaymentLink(opts: {
  amount: number;
  referenceId: string;
  description: string;
  customerName: string;
  customerPhone: string;
  callbackUrl: string;
}) {
  const phone = opts.customerPhone.replace(/\D/g, "").slice(-10);
  return call<{ id: string; short_url: string; status: string }>("POST", "/payment_links", {
    amount: paise(opts.amount),
    currency: "INR",
    accept_partial: false,
    reference_id: opts.referenceId,
    description: opts.description.slice(0, 2048),
    customer: { name: opts.customerName || "Shop owner", ...(phone.length === 10 ? { contact: `+91${phone}` } : {}) },
    notify: { sms: phone.length === 10, email: false },
    reminder_enable: true,
    callback_url: opts.callbackUrl,
    callback_method: "get",
    expire_by: Math.floor(Date.now() / 1000) + 30 * 24 * 3600,
    notes: { xero_invoice: opts.referenceId },
  });
}

export function fetchPaymentLink(id: string) {
  return call<{ id: string; status: string; payments?: { payment_id: string }[] | null }>("GET", `/payment_links/${id}`);
}

/* ---------- Subscriptions (₹/month by autopay) ---------- */

export type RzpSubscription = {
  id: string;
  plan_id: string;
  status: "created" | "authenticated" | "active" | "pending" | "halted" | "cancelled" | "completed" | "expired" | "paused";
  paid_count: number;
  charge_at: number | null;
  current_end: number | null;
};
export type RzpInvoice = {
  id: string;
  status: string;
  payment_id: string | null;
  amount: number;
  billing_start: number | null;
  billing_end: number | null;
  paid_at: number | null;
};

export const fetchSubscription = (id: string) => call<RzpSubscription>("GET", `/subscriptions/${id}`);
export const fetchPlan = (id: string) =>
  call<{ id: string; period: string; interval: number; item: { amount: number; currency: string } }>("GET", `/plans/${id}`);
export const fetchSubscriptionInvoices = (id: string) =>
  call<{ items: RzpInvoice[] }>("GET", `/invoices?subscription_id=${id}&count=100`);
export const cancelSubscription = (id: string, atCycleEnd: boolean) =>
  call<RzpSubscription>("POST", `/subscriptions/${id}/cancel`, { cancel_at_cycle_end: atCycleEnd });

export function createSubscription(opts: { planId: string; startAt: number | null; shopId: string; shopName: string }) {
  return call<RzpSubscription>("POST", "/subscriptions", {
    plan_id: opts.planId,
    total_count: 50, // months; the shop can turn it off any time
    quantity: 1,
    customer_notify: true,
    ...(opts.startAt ? { start_at: opts.startAt } : {}),
    notes: { xero_shop: opts.shopId, shop: opts.shopName.slice(0, 100) },
  });
}
