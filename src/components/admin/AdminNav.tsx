"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Receipt, Store, Users } from "lucide-react";

const NAV = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/shops", label: "Shops", icon: Store },
  { href: "/admin/bills", label: "Bills", icon: Receipt },
  { href: "/admin/accounts", label: "Sign-ups", icon: Users },
];

export function AdminNav() {
  const path = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto">
      {NAV.map(({ href, label, icon: Icon }) => {
        const on = href === "/admin" ? path === "/admin" : path.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            className={`inline-flex items-center gap-2 h-9 px-3 rounded-lg text-sm font-medium whitespace-nowrap ${
              on ? "bg-ink text-white" : "text-ink-2 hover:bg-paper"
            }`}
          >
            <Icon size={16} /> {label}
          </Link>
        );
      })}
    </nav>
  );
}

export function RangeTabs({ current, base }: { current: string; base: string }) {
  const R = [
    ["today", "Today"],
    ["7d", "7 days"],
    ["30d", "30 days"],
    ["90d", "90 days"],
    ["all", "All time"],
  ];
  return (
    <div className="inline-flex rounded-xl bg-white border border-line p-1 overflow-x-auto max-w-full">
      {R.map(([k, l]) => (
        <Link
          key={k}
          href={`${base}?r=${k}`}
          className={`h-8 px-3 grid place-items-center rounded-lg text-sm font-medium whitespace-nowrap ${
            current === k ? "bg-ink text-white" : "text-ink-2"
          }`}
        >
          {l}
        </Link>
      ))}
    </div>
  );
}
