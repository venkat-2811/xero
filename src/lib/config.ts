/** Xero's share of every online payment. The rest goes to the shop's bank account through Razorpay Route. */
export const COMMISSION_PCT = 5;

/** Uploaded files are deleted this long after an order is placed, even if never collected. */
export const FILE_RETENTION_HOURS = 24;

/** Printed and ready: files are deleted this long after, if the customer doesn't tap COLLECTED first. */
export const READY_RETENTION_HOURS = 2;

/** Orders that were never paid online are removed after this long. */
export const UNPAID_EXPIRY_HOURS = 2;

export const MAX_FILE_MB = 25;

export type PaymentMethod = "online" | "upi" | "counter";

/** Shown on the policy pages and footer. Razorpay checks these during account activation. */
export const BUSINESS = {
  name: "Xero by Fndora",
  legalName: "FNDORA", // as on the Shops & Establishments certificate
  operator: "Sunkara Venkata Karthik Sai", // proprietor
  udyam: "UDYAM-TS-02-0405426",
  email: process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "venkatakarthiksai.s@gmail.com",
  phone: process.env.NEXT_PUBLIC_SUPPORT_PHONE || "+91 93472 87154",
  address:
    process.env.NEXT_PUBLIC_BUSINESS_ADDRESS ||
    "FNDORA, 6th Floor, Google for Startups, T-Hub, Raidurgam Panmaktha, Serilingampally, Rangareddy, Hyderabad, Telangana 500081, India",
};

/** Who shop owners call about their plan. */
export const OWNER_HELP = { email: "venkatakarthiksai.s@gmail.com", phone: "+91 9347287154" };

/* ---------------- Shop billing (what shops pay Xero) ---------------- */

/** "commission": COMMISSION_PCT of each order, billed weekly. "monthly": flat fee per month. */
export type Plan = "commission" | "monthly";
export const MONTHLY_PLAN_PRICE = 1999;
/** Every new shop uses Xero free for this many days, then its chosen plan starts. */
export const FREE_DAYS = 7;
/** Bills smaller than this are carried into the next bill instead of being charged. */
export const MIN_BILL_AMOUNT = 100;
/** Days a shop has to pay a bill before new orders are paused. */
export const BILL_GRACE_DAYS = 3;
/** Monthly order value above which ₹1,999/month is cheaper than 5%. */
export const PLAN_BREAK_EVEN = Math.round((MONTHLY_PLAN_PRICE * 100) / COMMISSION_PCT);
