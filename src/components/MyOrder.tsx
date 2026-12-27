"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronRight, Printer } from "lucide-react";

/** Way back to an order placed on this phone today, e.g. to tap COLLECTED after closing the page. */
export function MyOrder() {
  const [order, setOrder] = useState<{ id: string; t: string; shop: string } | null>(null);
  useEffect(() => {
    try {
      const [last] = JSON.parse(localStorage.getItem("xero_orders") || "[]");
      if (last && Date.now() - last.at < 24 * 3600_000) setOrder(last);
    } catch {}
  }, []);
  if (!order) return null;
  return (
    <Link href={`/o/${order.id}?t=${order.t}`} className="card flex items-center gap-3 px-4 py-3 border-brand/30 bg-mint-2">
      <Printer size={20} className="text-brand-dark shrink-0" />
      <span className="flex-1 min-w-0">
        <span className="block font-semibold text-[15px]">Your latest order</span>
        <span className="block text-sm text-muted truncate">{order.shop}</span>
      </span>
      <ChevronRight size={18} className="text-muted" />
    </Link>
  );
}
