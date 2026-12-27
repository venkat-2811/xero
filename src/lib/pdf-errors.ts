/** An error whose message can be shown to the customer as it is. */
export class FriendlyError extends Error {
  /** HTTP status when it came from our server */
  status?: number;
}
/** Password-protected PDF, e.g. e-Aadhaar or a bank statement. */
export class LockedPdfError extends Error {}
