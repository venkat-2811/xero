import type { Metadata } from "next";
import Link from "next/link";
import { unstable_cache } from "next/cache";
import { SiteFooter, SiteHeader } from "@/components/Site";
import { fetchAll } from "@/lib/parallel";
import { rupees } from "@/lib/pricing";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const metadata: Metadata = {
  title: "Shops on Xero",
  description: "The print shops where Xero is being tested, with their services and prices.",
  alternates: { canonical: "/partner-shops" },
};
export const revalidate = 300;

type Shop = {
  slug: string;
  name: string;
  address: string | null;
  area: string | null;
  city: string | null;
  hours: string | null;
  services: { key: string; name: string; price: number; is_active: boolean; sort: number }[];
};

const allShops = unstable_cache(
  () =>
    fetchAll<Shop>((a, b) =>
      supabaseAdmin()
        .from("shops")
        .select("slug,name,address,area,city,hours,services(key,name,price,is_active,sort)")
        .order("name")
        .order("slug")
        .range(a, b)
    ),
  ["partner-shops"],
  { revalidate: 300 }
);

/** The address as typed by the owner, plus area and city only when it doesn't already say them. */
function place(s: Shop) {
  const parts = [s.address?.trim().replace(/[.,\s]+$/, "") ?? ""].filter(Boolean);
  for (const p of [s.area, s.city]) if (p && !parts.join(" ").toLowerCase().includes(p.toLowerCase())) parts.push(p);
  return parts.join(", ");
}

export default async function PartnerShops() {
  const shops = await allShops().catch(() => null);
  return (
    <div className="min-h-dvh bg-paper flex flex-col">
      <SiteHeader />
      <main className="flex-1 mx-auto w-full max-w-5xl px-4 sm:px-6 py-10">
        <h1 className="text-3xl sm:text-4xl font-bold text-ink">Shops on Xero</h1>
        <p className="mt-3 text-ink-2 max-w-2xl">
          Xero is new and in its testing stage. These are the shops where we are trying it out, with the owners&apos; permission. They are not paying customers or
          business partners yet.
        </p>
        {!shops && <p className="mt-8 card p-5 text-ink-2">The list couldn&apos;t load. Please refresh the page.</p>}
        <ul className="mt-8 grid gap-4 md:grid-cols-2">
          {shops?.map((s) => {
            const priced = s.services.filter((v) => v.is_active && Number(v.price) > 0).sort((a, b) => a.sort - b.sort);
            return (
              <li key={s.slug} className="card p-5 flex flex-col">
                <h2 className="text-lg font-bold text-ink">{s.name}</h2>
                <p className="mt-1 text-sm text-ink-2">{place(s)}</p>
                {s.hours && <p className="mt-1 text-sm text-muted">Hours: {s.hours}</p>}
                <ul className="mt-4 flex-1 divide-y divide-line border-y border-line text-sm">
                  {priced.map((v) => (
                    <li key={v.key} className="flex justify-between gap-4 py-2">
                      <span className="text-ink-2">{v.name}</span>
                      <span className="font-semibold text-ink tabular-nums">{rupees(Number(v.price))}</span>
                    </li>
                  ))}
                  {priced.length === 0 && <li className="py-2 text-muted">No prices added yet</li>}
                </ul>
                <Link href={`/s/${s.slug}`} className="mt-4 btn-ghost">Open shop page</Link>
              </li>
            );
          })}
        </ul>
      </main>
      <SiteFooter />
    </div>
  );
}
