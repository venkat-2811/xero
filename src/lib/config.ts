/** Xero's share of every online payment. The rest goes to the shop's bank account through Razorpay Route. */
export const COMMISSION_PCT = 5;

/** Uploaded files are deleted this long after an order is placed, even if never collected. */
export const FILE_RETENTION_HOURS = 24;

/** Orders that were never paid online are removed after this long. */
export const UNPAID_EXPIRY_HOURS = 2;

export const MAX_FILE_MB = 25;

export type PaymentMethod = "online" | "upi" | "counter";

/** Shown on the policy pages and footer. Razorpay checks these during account activation. */
export const BUSINESS = {
  name: "Xero by Fndora",
  operator: "Sunkara Venkata Karthik Sai", // legal operator until Fndora is incorporated
  email: process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? "",
  phone: process.env.NEXT_PUBLIC_SUPPORT_PHONE ?? "",
  address: process.env.NEXT_PUBLIC_BUSINESS_ADDRESS ?? "Hyderabad, Telangana, India",
};
