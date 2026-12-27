"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Clock, Loader2, LocateFixed, MapPin, Navigation, Search, Store, Users } from "lucide-react";
import { MyOrder } from "@/components/MyOrder";
import { Logo } from "@/components/Logo";
import { directionsUrl, formatDistance } from "@/lib/geo";
import { rupees } from "@/lib/pricing";

type ShopRow = {
  id: string;
  slug: string;
  name: string;
  area: string | null;
  address: string;
  city: string;
  lat: number | null;
  lng: number | null;
  is_open: boolean;
  accepts_remote: boolean;
  hours: string | null;
  distance_km: number | null;
  prices: { bw?: number; color?: number };
  in_queue: number;
  paused?: boolean;
};

type LocState = "asking" | "granted" | "denied" | "unsupported";

export default function ShopFinder() {
  const [loc, setLoc] = useState<{ lat: number; lng: number } | null>(null);
  const [locState, setLocState] = useState<LocState>("asking");
  const [q, setQ] = useState("");
  const [shops, setShops] = useState<ShopRow[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const reqId = useRef(0);

  const askLocation = useCallback(() => {
    if (!("geolocation" in navigator)) {
      setLocState("unsupported");
      return;
    }
    setLocState("asking");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLoc({ lat: p.coords.latitude, lng: p.coords.longitude });
        setLocState("granted");
      },
      () => setLocState("denied"),
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 }
    );
  }, []);

  useEffect(() => askLocation(), [askLocation]);

  useEffect(() => {
    // the list shows straight away; it sorts itself by distance once the phone knows where it is
    const id = ++reqId.current;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const sp = new URLSearchParams();
        if (q.trim()) sp.set("q", q.trim());
        if (loc) {
          // about 100 m: enough to sort shops, and we never send the exact spot
          sp.set("lat", loc.lat.toFixed(3));
          sp.set("lng", loc.lng.toFixed(3));
        }
        const res = await fetch(`/api/shops?${sp}`);
        const json = await res.json();
        if (id !== reqId.current) return;
        if (!res.ok) throw new Error(json.error);
        setShops(json.shops);
        setError("");
      } catch {
        if (id === reqId.current) setError("Couldn't load shops. Check your internet and try again.");
      } finally {
        if (id === reqId.current) setLoading(false);
      }
    }, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [q, loc]);

  return (
    <main className="min-h-dvh bg-paper">
      <header className="sticky top-0 z-20 bg-white/90 backdrop-blur border-b border-line">
        <div className="mx-auto max-w-2xl px-4 h-14 flex items-center justify-between">
          <Logo size={26} />
          <span className="text-sm text-muted">Shops near you</span>
        </div>
        <div className="mx-auto max-w-2xl px-4 pb-3">
          <label className="relative block">
            <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
            <input
              className="input pl-11"
              placeholder="Search shop name or area (e.g. Vanasthalipuram)"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              inputMode="search"
            />
          </label>
        </div>
      </header>

      <div className="mx-auto max-w-2xl px-4 py-4 space-y-3">
        <MyOrder />
        {locState === "asking" && (
          <Notice icon={<Loader2 className="animate-spin" size={18} />}>Finding your location…</Notice>
        )}
        {(locState === "denied" || locState === "unsupported") && (
          <Notice icon={<MapPin size={18} />}>
            <span>
              Location is off, so shops aren&apos;t sorted by distance. Search by area, or{" "}
              <button onClick={askLocation} className="font-semibold text-brand underline underline-offset-2">
                allow location
              </button>
              .
            </span>
          </Notice>
        )}
        {locState === "granted" && (
          <div className="flex items-center gap-2 text-sm text-muted px-1">
            <LocateFixed size={16} className="text-brand" /> Sorted by distance from you
          </div>
        )}

        {error && <Notice icon={<MapPin size={18} />}>{error}</Notice>}

        {loading && !shops && (
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="card h-36 animate-pulse bg-white" />
            ))}
          </div>
        )}

        {shops && shops.length === 0 && !loading && (
          <div className="card p-8 text-center">
            <Store className="mx-auto text-muted" />
            <p className="mt-3 font-semibold">No shops found{q ? ` for “${q}”` : ""}</p>
            <p className="mt-1 text-sm text-muted">
              Tell your nearby xerox shop about Xero — they can join free at{" "}
              <Link className="text-brand font-medium" href="/owner/signup">
                xero / join
              </Link>
              .
            </p>
          </div>
        )}

        {shops?.map((s) => (
          <article key={s.id} className="card p-4 animate-pop">
            <div className="flex items-start gap-3">
              <div className="grid place-items-center size-12 shrink-0 rounded-xl bg-mint text-brand-dark font-display text-lg font-bold">
                {s.name.slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-semibold text-[17px] text-ink truncate">{s.name}</h2>
                  {s.distance_km != null && (
                    <span className="text-sm font-semibold text-ink shrink-0">{formatDistance(s.distance_km)}</span>
                  )}
                </div>
                <p className="text-sm text-muted truncate">{[s.area, s.city].filter(Boolean).join(", ")}</p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {s.is_open ? (
                    <span className="pill bg-mint text-brand-dark">● Open</span>
                  ) : (
                    <span className="pill bg-slate-100 text-muted">Closed now</span>
                  )}
                  {s.is_open && (
                    <span className="pill bg-paper text-ink-2 border border-line">
                      <Users size={12} /> {s.in_queue === 0 ? "No queue" : `${s.in_queue} in queue`}
                    </span>
                  )}
                  {s.hours && (
                    <span className="pill bg-paper text-ink-2 border border-line">
                      <Clock size={12} /> {s.hours}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="mt-3 flex items-center gap-4 text-sm text-ink-2">
              {s.prices.bw != null && (
                <span>
                  B/W <b className="text-ink">{rupees(s.prices.bw)}</b>
                  <span className="text-muted">/page</span>
                </span>
              )}
              {s.prices.color != null && (
                <span>
                  Colour <b className="text-ink">{rupees(s.prices.color)}</b>
                  <span className="text-muted">/page</span>
                </span>
              )}
            </div>

            <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
              {s.accepts_remote ? (
                <Link href={`/s/${s.slug}`} className="btn-primary">
                  Order prints
                </Link>
              ) : (
                <span className="btn-ghost text-muted cursor-default text-sm">
                  {s.paused ? "Not taking Xero orders now" : "Scan the QR at the shop to order"}
                </span>
              )}
              {s.lat != null && s.lng != null && (
                <a href={directionsUrl(s.lat, s.lng)} target="_blank" rel="noreferrer" className="btn-ghost">
                  <Navigation size={16} /> Directions
                </a>
              )}
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}

function Notice({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-xl bg-white border border-line px-4 py-3 text-sm text-ink-2">
      <span className="text-brand">{icon}</span>
      {children}
    </div>
  );
}
