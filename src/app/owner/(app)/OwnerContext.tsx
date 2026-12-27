"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { ExternalLink, IndianRupee, ListOrdered, Loader2, LogOut, QrCode, Receipt, Settings, Tags } from "lucide-react";
import { rupees } from "@/lib/pricing";
import { freeDaysLeft, fmtDate, istDate } from "@/lib/billing-shared";
import { Logo } from "@/components/Logo";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { PlanReminder, TrialLocked } from "./TrialGate";
import type { Plan } from "@/lib/config";
import type { Shop } from "@/lib/types";

type Ctx = {
  user: User;
  shop: Shop | null;
  setShop: (s: Shop) => void;
  reloadShop: () => Promise<void>;
  /** call after a plan is chosen, so reminders stop and the shop unlocks */
  planChosen: () => void;
};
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

const NAV_DESKTOP_EXTRA = [{ href: "/owner/billing", label: "Billing", icon: Receipt }];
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
  const [bill, setBill] = useState<{ amount: number; due_at: string | null; razorpay_link_url: string | null } | null>(null);

  const reloadShop = useCallback(async () => {
    const sb = supabaseBrowser();
    const { data } = await sb.from("shops").select("*").maybeSingle();
    setShop(data as Shop | null);
  }, []);

  useEffect(() => {
    (async () => {
      const sb = supabaseBrowser();
      // Read from this device, no waiting. The database checks the login itself on every request.
      const { data } = await sb.auth.getSession();
      if (!data.session) {
        router.replace("/owner/login");
        return;
      }
      setUser(data.session.user);
      await reloadShop();
      setReady(true);
    })();
  }, [router, reloadShop]);

  // No print price yet → customers can't order, so say it on every owner page
  const [noPrices, setNoPrices] = useState(false);
  const shopId = shop?.id;
  const onPrices = path === "/owner/services";
  useEffect(() => {
    // checked once, and again after leaving the Prices page
    if (!shopId || onPrices) return setNoPrices(false);
    supabaseBrowser()
      .from("services")
      .select("id", { count: "exact", head: true })
      .eq("shop_id", shopId)
      .eq("category", "print")
      .eq("is_active", true)
      .then(({ count, error }: { count: number | null; error: unknown }) => setNoPrices(!error && count === 0));
  }, [shopId, onPrices]);

  // "I'll choose after the trial": no plan yet → reminders on the last two days, then the dashboard locks
  const [undecided, setUndecided] = useState(false);
  const [planReady, setPlanReady] = useState(false);
  const [today, setToday] = useState(() => istDate());
  const [waitingOrders, setWaitingOrders] = useState(0);
  const planChosen = useCallback(() => {
    setUndecided(false);
    void reloadShop();
  }, [reloadShop]);
  useEffect(() => {
    if (!shopId) return;
    let stopped = false;
    const check = async () => {
      const { count, error } = await supabaseBrowser()
        .from("plan_periods")
        .select("id", { count: "exact", head: true })
        .eq("shop_id", shopId);
      if (stopped) return;
      if (error) return void setTimeout(() => !stopped && check(), 5000); // never lock a shop because of a bad connection
      setUndecided(count === 0);
      setPlanReady(true);
    };
    void check();
    return () => {
      stopped = true;
    };
  }, [shopId]);
  useEffect(() => {
    const t = setInterval(() => setToday(istDate()), 30_000); // the page often stays open past midnight
    return () => clearInterval(t);
  }, []);
  const daysLeft = shop?.billing_starts_on ? freeDaysLeft(shop.billing_starts_on, today) : 0;
  const locked = !!shop && planReady && undecided && daysLeft === 0;
  useEffect(() => {
    if (!locked || !shopId) return;
    // orders placed before the lock can still be printed
    const count = async () => {
      const { count: n } = await supabaseBrowser()
        .from("orders")
        .select("id", { count: "exact", head: true })
        .eq("shop_id", shopId)
        .in("status", ["queued", "printing"]);
      setWaitingOrders(n ?? 0);
    };
    void count();
    void reloadShop(); // the trial may have been extended
    const t = setInterval(() => {
      void count();
      void reloadShop();
    }, 60_000);
    return () => clearInterval(t);
  }, [locked, shopId, reloadShop]);
  const chosen = (plan: Plan) => {
    planChosen();
    if (plan === "monthly") router.push("/owner/billing"); // autopay can be set up there
  };
  const showLock = locked && !(path === "/owner" && waitingOrders > 0);

  // Unpaid Xero bill → banner on every owner page
  useEffect(() => {
    if (!shopId) return;
    const load = async () => {
      const { data } = await supabaseBrowser()
        .from("invoices")
        .select("amount,due_at,razorpay_link_url")
        .eq("shop_id", shopId)
        .eq("status", "open")
        .order("due_at")
        .limit(5);
      if (!data?.length) return setBill(null);
      setBill({
        amount: data.reduce((a: number, i: { amount: number }) => a + Number(i.amount), 0),
        due_at: data[0].due_at,
        razorpay_link_url: data.length === 1 ? data[0].razorpay_link_url : null,
      });
    };
    load();
    const t = setInterval(() => document.visibilityState === "visible" && load(), 5 * 60000);
    return () => clearInterval(t);
  }, [shopId]);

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
    <OwnerCtx.Provider value={{ user, shop, setShop, reloadShop, planChosen }}>
      <div className="min-h-dvh bg-paper">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-line no-print">
          <div className="mx-auto max-w-6xl px-4 h-14 flex items-center gap-4">
            <Logo size={26} href="/owner" />
            {shop && (
              <nav className="hidden md:flex items-center gap-1 ml-4">
                {[...NAV, ...NAV_DESKTOP_EXTRA].map(({ href, label, icon: Icon }) => (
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
        {bill && path !== "/owner/billing" && <BillBanner bill={bill} />}
        {noPrices && (
          <div className="no-print bg-warn-bg text-warn">
            <div className="mx-auto max-w-6xl px-4 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              <span className="flex-1 font-medium">Customers can&apos;t order yet. Add your print prices first.</span>
              <Link href="/owner/services" className="font-semibold underline underline-offset-2">
                Add prices
              </Link>
            </div>
          </div>
        )}
        {!locked && !bill && shop && path !== "/owner/billing" && <FreeBanner startsOn={shop.billing_starts_on} undecided={undecided} />}
        {locked && !showLock && (
          <div className="no-print bg-danger text-white">
            <div className="mx-auto max-w-6xl px-4 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              <span className="flex-1 font-medium">Your free trial has ended. New orders are off. Finish these, then choose a plan.</span>
              <Link href="/owner/billing" className="font-semibold underline underline-offset-2">
                Choose a plan
              </Link>
            </div>
          </div>
        )}
        <div className="pb-20 md:pb-0">{showLock ? <TrialLocked waiting={waitingOrders} onChosen={chosen} /> : children}</div>
        {shop && planReady && undecided && daysLeft > 0 && (
          <PlanReminder shopId={shop.id} daysLeft={daysLeft} endsOn={shop.billing_starts_on!} onChosen={chosen} />
        )}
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

function FreeBanner({ startsOn, undecided }: { startsOn?: string; undecided: boolean }) {
  const left = startsOn ? freeDaysLeft(startsOn) : 0;
  if (!left) return null;
  return (
    <div className="no-print bg-mint text-brand-dark">
      <div className="mx-auto max-w-6xl px-4 py-2 flex flex-wrap items-center gap-x-3 text-sm">
        <span className="flex-1 font-medium">
          Free plan: {left === 1 ? "last day today" : `${left} days left`}. No Xero fee on orders until {fmtDate(startsOn!, { day: "numeric", month: "short" })}.
        </span>
        <Link href="/owner/billing" className="underline underline-offset-2">
          {undecided ? "Choose your plan" : "See plans"}
        </Link>
      </div>
    </div>
  );
}

function BillBanner({ bill }: { bill: { amount: number; due_at: string | null; razorpay_link_url: string | null } }) {
  const late = !!bill.due_at && new Date(bill.due_at) < new Date();
  const due = bill.due_at
    ? new Date(new Date(bill.due_at).getTime() - 86400000).toLocaleDateString("en-IN", {
        timeZone: "Asia/Kolkata",
        weekday: "short",
        day: "numeric",
        month: "short",
      })
    : "";
  return (
    <div className={`no-print ${late ? "bg-danger text-white" : "bg-warn-bg text-warn"}`}>
      <div className="mx-auto max-w-6xl px-4 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <Receipt size={16} />
        <span className="flex-1 font-medium">
          {late
            ? `New Xero orders are paused. Pay your bill of ${rupees(bill.amount)} to resume.`
            : `Your Xero bill of ${rupees(bill.amount)} is due by ${due}.`}
        </span>
        {bill.razorpay_link_url ? (
          <a
            href={bill.razorpay_link_url}
            className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg font-semibold ${late ? "bg-white text-danger" : "bg-warn text-white"}`}
          >
            Pay now <ExternalLink size={13} />
          </a>
        ) : null}
        <Link href="/owner/billing" className="underline underline-offset-2">
          View bill
        </Link>
      </div>
    </div>
  );
}
