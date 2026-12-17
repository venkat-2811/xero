"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { IndianRupee, ListOrdered, Loader2, LogOut, QrCode, Settings, Tags } from "lucide-react";
import { Logo } from "@/components/Logo";
import { supabaseBrowser } from "@/lib/supabase/browser";
import type { Shop } from "@/lib/types";

type Ctx = { user: User; shop: Shop | null; setShop: (s: Shop) => void; reloadShop: () => Promise<void> };
export const OwnerCtx = createContext<Ctx | null>(null);

export function useOwner() {
  const c = useContext(OwnerCtx);
  if (!c) throw new Error("useOwner outside provider");
  return c;
}
export function useShop() {
  const { shop } = useOwner();
  return shop!;
}

const NAV = [
  { href: "/owner", label: "Queue", icon: ListOrdered },
  { href: "/owner/earnings", label: "Earnings", icon: IndianRupee },
  { href: "/owner/services", label: "Prices", icon: Tags },
  { href: "/owner/qr", label: "QR code", icon: QrCode },
  { href: "/owner/settings", label: "Shop", icon: Settings },
];

export function OwnerProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [user, setUser] = useState<User | null>(null);
  const [shop, setShop] = useState<Shop | null>(null);
  const [ready, setReady] = useState(false);

  const reloadShop = useCallback(async () => {
    const sb = supabaseBrowser();
    const { data } = await sb.from("shops").select("*").maybeSingle();
    setShop(data as Shop | null);
  }, []);

  useEffect(() => {
    (async () => {
      const sb = supabaseBrowser();
      const { data } = await sb.auth.getUser();
      if (!data.user) {
        router.replace("/owner/login");
        return;
      }
      setUser(data.user);
      await reloadShop();
      setReady(true);
    })();
  }, [router, reloadShop]);

  useEffect(() => {
    if (!ready) return;
    if (!shop && path !== "/owner/onboarding") router.replace("/owner/onboarding");
    if (shop && path === "/owner/onboarding") router.replace("/owner");
  }, [ready, shop, path, router]);

  if (!ready || !user || (!shop && path !== "/owner/onboarding")) {
    return (
      <div className="min-h-dvh grid place-items-center">
        <Loader2 className="animate-spin text-brand" size={30} />
      </div>
    );
  }

  return (
    <OwnerCtx.Provider value={{ user, shop, setShop, reloadShop }}>
      <div className="min-h-dvh bg-paper">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-line no-print">
          <div className="mx-auto max-w-6xl px-4 h-14 flex items-center gap-4">
            <Logo size={26} href="/owner" />
            {shop && (
              <nav className="hidden md:flex items-center gap-1 ml-4">
                {NAV.map(({ href, label, icon: Icon }) => (
                  <Link
                    key={href}
                    href={href}
                    className={`inline-flex items-center gap-2 h-9 px-3 rounded-lg text-sm font-medium ${
                      path === href ? "bg-ink text-white" : "text-ink-2 hover:bg-paper"
                    }`}
                  >
                    <Icon size={16} /> {label}
                  </Link>
                ))}
              </nav>
            )}
            <div className="ml-auto flex items-center gap-3">
              {shop && <span className="hidden sm:block text-sm font-medium text-ink-2 truncate max-w-48">{shop.name}</span>}
              <button
                className="grid place-items-center size-9 rounded-lg text-muted hover:bg-paper"
                aria-label="Log out"
                title="Log out"
                onClick={async () => {
                  await supabaseBrowser().auth.signOut();
                  router.replace("/owner/login");
                }}
              >
                <LogOut size={18} />
              </button>
            </div>
          </div>
        </header>
        <div className="pb-20 md:pb-0">{children}</div>
        {shop && (
          <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-line grid grid-cols-5 pb-[env(safe-area-inset-bottom)] no-print">
            {NAV.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${
                  path === href ? "text-brand" : "text-muted"
                }`}
              >
                <Icon size={20} /> {label}
              </Link>
            ))}
          </nav>
        )}
      </div>
    </OwnerCtx.Provider>
  );
}
