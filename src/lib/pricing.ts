import type { PrintSettings, Service } from "./types";

/** Which price-list entry applies to a print job. */
export function printServiceKey(s: Pick<PrintSettings, "color" | "duplex" | "paper">): string {
  if (s.paper === "A3") return s.color ? "print_color_a3" : "print_bw_a3";
  if (s.color) return s.duplex ? "print_color_duplex" : "print_color";
  return s.duplex ? "print_bw_duplex" : "print_bw";
}

/** Finds the active price for a print job; double-sided falls back to the single-side price. */
export function findPrintService(services: Service[], s: Pick<PrintSettings, "color" | "duplex" | "paper">) {
  const active = services.filter((x) => x.is_active);
  const byKey = (k: string) => active.find((x) => x.key === k);
  return byKey(printServiceKey(s)) ?? (s.duplex ? byKey(printServiceKey({ ...s, duplex: false })) : undefined);
}

/**
 * Parses a page range like "1-3, 5, 8-" against a document's page count.
 * Returns zero-based page indexes, or null when the range is invalid.
 * An empty range means all pages.
 */
export function parsePageRange(range: string, pageCount: number): number[] | null {
  const r = range.trim();
  if (!r) return Array.from({ length: pageCount }, (_, i) => i);
  const pages: number[] = [];
  for (const part of r.split(",")) {
    const p = part.trim();
    if (!p) continue;
    const m = p.match(/^(\d+)?\s*(-)?\s*(\d+)?$/);
    if (!m || (!m[1] && !m[3])) return null;
    const start = m[1] ? parseInt(m[1], 10) : 1;
    const end = m[2] ? (m[3] ? parseInt(m[3], 10) : pageCount) : start;
    if (start < 1 || end < start || end > pageCount) return null;
    for (let i = start; i <= end; i++) pages.push(i - 1);
  }
  return pages.length ? pages : null;
}

export function sidesFor(pagesSelected: number, copies: number) {
  return pagesSelected * copies;
}

export function round2(n: number) {
  return Math.round(n * 100) / 100;
}

export function rupees(n: number | string) {
  const v = typeof n === "string" ? parseFloat(n) : n;
  return (
    "₹" +
    v.toLocaleString("en-IN", {
      minimumFractionDigits: Number.isInteger(v) ? 0 : 2,
      maximumFractionDigits: 2,
    })
  );
}
