import { findPrintService, finishQty, parsePageRange, round2, splitByColor } from "@/lib/pricing";
import type { PrintSettings, Service } from "@/lib/types";

export type SourceKind = "upload" | "photo" | "text" | "web" | "idcard";
export type CartFile = {
  id: string;
  name: string;
  kind: SourceKind;
  bytes: Uint8Array;
  pages: number;
  preview?: string;
  settings: PrintSettings;
};

export type PricedFile = ReturnType<typeof priceFile>;

/** Works out what one document costs. The server repeats this sum, so this is only for showing. */
export function priceFile(file: CartFile, services: Service[]) {
  const s = file.settings;
  const chosen = parsePageRange(s.range, file.pages);
  let parts: { color: boolean; sides: number; svc: Service | undefined; amount: number }[] = [];
  if (chosen) {
    if (s.perSide > 1) {
      parts = [{ color: s.color, sides: Math.ceil(chosen.length / s.perSide), svc: undefined, amount: 0 }];
    } else {
      parts = (splitByColor(s, file.pages) ?? []).map((p) => ({ color: p.color, sides: p.pages.length, svc: undefined, amount: 0 }));
    }
    for (const p of parts) {
      p.svc = findPrintService(services, { color: p.color, duplex: s.duplex, paper: s.paper });
      p.amount = p.svc ? round2(p.sides * s.copies * p.svc.price) : 0;
    }
  }
  const sides = parts.reduce((a, p) => a + p.sides, 0);
  const finish = s.finish
    .map((id) => services.find((x) => x.id === id))
    .filter((x): x is Service => !!x)
    .map((svc) => {
      const qty = finishQty(svc, sides, s.duplex, s.copies);
      return { svc, qty, amount: round2(qty * svc.price) };
    });
  return {
    file,
    chosen,
    parts,
    sides,
    finish,
    printAmount: round2(parts.reduce((a, p) => a + p.amount, 0)),
    amount: round2(parts.reduce((a, p) => a + p.amount, 0) + finish.reduce((a, f) => a + f.amount, 0)),
    ok: parts.length > 0 && parts.every((p) => !!p.svc),
  };
}

export const price = (n: number, show: (n: number) => string) => (n === 0 ? "Free" : show(n));
/** "Lamination · A4" → "Lamination A4" for small buttons */
export const shortName = (s: Service) => s.name.replace(" · ", " ");
