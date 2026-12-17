"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LayoutDashboard, LogOut, Receipt, Store, Users } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/browser";

const NAV = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/shops", label: "Shops", icon: Store },
  { href: "/admin/bills", label: "Bills", icon: Receipt },
  { href: "/admin/accounts", label: "Sign-ups", icon: Users },
];

/** Left sidebar on desktop, a scrolling row on phones (same layout as the JobKaro admin). */
export function AdminNav({ email }: { email: string }) {
  const path = usePathname();
  const router = useRouter();
  return (
    <aside className="lg:sticky lg:top-6 lg:self-start">
      <p className="hidden lg:block text-xs font-semibold uppercase tracking-wide text-muted px-3 mb-2">Admin</p>
      <nav className="flex lg:flex-col gap-1 overflow-x-auto">
        {NAV.map(({ href, label, icon: Icon }) => {
          const on = href === "/admin" ? path === "/admin" : path.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              className={`inline-flex items-center gap-2 h-9 px-3 rounded-lg text-sm font-medium whitespace-nowrap ${
                on ? "bg-ink text-white" : "text-ink-2 hover:bg-white"
              }`}
            >
              <Icon size={16} /> {label}
            </Link>
          );
        })}
        <button
          onClick={async () => {
            await supabaseBrowser().auth.signOut();
            router.replace("/owner/login");
          }}
          className="inline-flex items-center gap-2 h-9 px-3 rounded-lg text-sm font-medium text-muted hover:bg-white whitespace-nowrap lg:mt-4"
        >
          <LogOut size={16} /> Sign out
        </button>
      </nav>
      <p className="hidden lg:block px-3 mt-3 text-xs text-muted break-all">{email}</p>
    </aside>
  );
}
