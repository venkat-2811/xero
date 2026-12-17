"use client";

import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";

export type MapShop = {
  id: string;
  name: string;
  area: string | null;
  lat: number;
  lng: number;
  status: "open" | "closed" | "paused";
  orders: number;
  value: number;
};

const COLOR = { open: "#16a34a", closed: "#64748b", paused: "#dc2626" };

/** Shop locations on an OpenStreetMap map. Bigger dot = more orders. */
export function AdminMap({ shops, height = 380 }: { shops: MapShop[]; height?: number }) {
  const el = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let map: import("leaflet").Map | undefined;
    let cancelled = false;
    (async () => {
      const L = await import("leaflet");
      if (cancelled || !el.current) return;
      map = L.map(el.current, { scrollWheelZoom: false, attributionControl: true });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap",
      }).addTo(map);
      const max = Math.max(1, ...shops.map((s) => s.orders));
      const pts: [number, number][] = [];
      for (const s of shops) {
        pts.push([s.lat, s.lng]);
        L.circleMarker([s.lat, s.lng], {
          radius: 7 + Math.round((s.orders / max) * 11),
          color: "#fff",
          weight: 2,
          fillColor: COLOR[s.status],
          fillOpacity: 0.9,
        })
          .addTo(map)
          .bindPopup(
            `<b>${s.name.replace(/</g, "&lt;")}</b><br/>${(s.area ?? "").replace(/</g, "&lt;")}<br/>${s.orders} orders · ₹${Math.round(
              s.value
            ).toLocaleString("en-IN")}<br/><a href="/admin/shops/${s.id}">Open shop →</a>`
          );
      }
      if (pts.length > 1) map.fitBounds(pts, { padding: [30, 30] });
      else map.setView(pts[0] ?? [17.385, 78.4867], pts.length ? 15 : 11); // Hyderabad
    })();
    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [shops]);

  return (
    <div className="relative">
      <div ref={el} style={{ height }} className="w-full rounded-xl overflow-hidden z-0" />
      <div className="absolute bottom-2 left-2 z-[400] flex gap-2 rounded-lg bg-white/95 px-2.5 py-1.5 text-xs shadow">
        {(["open", "closed", "paused"] as const).map((k) => (
          <span key={k} className="inline-flex items-center gap-1 capitalize">
            <span className="size-2.5 rounded-full" style={{ background: COLOR[k] }} /> {k}
          </span>
        ))}
      </div>
    </div>
  );
}
