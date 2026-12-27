import type { PrintSettings, Service } from "./types";

/** Which price-list entry applies to a print job. */
export function printServiceKey(s: Pick<PrintSettings, "color" | "duplex" | "paper">): string {
  if (s.paper === "A3") return s.color ? "print_color_a3" : "print_bw_a3";
  if (s.paper === "Legal") return s.color ? "print_color_legal" : "print_bw_legal";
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

/** [0,1,2,4] → "1-3, 5" (page numbers people read, starting at 1). */
export function formatPages(indexes: number[]) {
  const xs = [...new Set(indexes)].sort((a, b) => a - b);
  const out: string[] = [];
  for (let i = 0; i < xs.length; ) {
    let j = i;
    while (xs[j + 1] === xs[j] + 1) j++;
    out.push(i === j ? `${xs[i] + 1}` : `${xs[i] + 1}-${xs[j] + 1}`);
    i = j + 1;
  }
  return out.join(", ");
}

export type PrintPartPlan = { color: boolean; pages: number[]; range: string };

/**
 * Splits one document into what goes to the B/W and the colour printer.
 * Returns null when a page range doesn't make sense.
 */
export function splitByColor(s: Pick<PrintSettings, "color" | "colorRange" | "range">, pageCount: number): PrintPartPlan[] | null {
  const pages = parsePageRange(s.range, pageCount);
  if (!pages) return null;
  if (!s.colorRange.trim()) return [{ color: s.color, pages, range: s.range.trim() }];
  const wanted = parsePageRange(s.colorRange, pageCount);
  if (!wanted) return null;
  const set = new Set(wanted);
  const colour = pages.filter((p) => set.has(p));
  const bw = pages.filter((p) => !set.has(p));
  const parts: PrintPartPlan[] = [];
  if (bw.length) parts.push({ color: false, pages: bw, range: colour.length ? formatPages(bw) : s.range.trim() });
  if (colour.length) parts.push({ color: true, pages: colour, range: bw.length ? formatPages(colour) : s.range.trim() });
  return parts;
}

/** How many to charge when a finishing service is added to one document. */
export function finishQty(svc: Pick<Service, "category">, pages: number, duplex: boolean, copies: number) {
  // lamination is per sheet of paper; stapling and binding are per finished copy
  return svc.category === "lamination" ? Math.ceil(pages / (duplex ? 2 : 1)) * copies : copies;
}

export const isFinishing = (s: Pick<Service, "category">) => s.category === "binding" || s.category === "lamination";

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
