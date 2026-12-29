import type { Metadata } from "next";
import Link from "next/link";
import { unstable_cache } from "next/cache";
import { ServiceArt } from "@/components/ServiceArt";
import { SiteFooter, SiteHeader } from "@/components/Site";
import { rupees } from "@/lib/pricing";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const metadata: Metadata = {
  title: "Printing services & prices",
  description: "Black and white and colour prints, lamination, spiral binding, passport photos, scanning and more from xerox shops near you.",
  alternates: { canonical: "/services" },
};
export const revalidate = 300;

type Item = { key: string; art: string; name: string; text: string; per: string };
const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: "Prints",
    items: [
      { key: "print_bw", art: "bw", name: "Black & white print, A4", text: "Notes, assignments, forms and letters on plain A4 paper, printed on one side.", per: "page" },
      { key: "print_bw_duplex", art: "duplex", name: "Black & white print, A4 both sides", text: "Printed on the front and back, so long documents use half the paper.", per: "page" },
      { key: "print_color", art: "color", name: "Colour print, A4", text: "Charts, photos, certificates and presentations in full colour on A4.", per: "page" },
      { key: "print_color_duplex", art: "duplex", name: "Colour print, A4 both sides", text: "Full colour on the front and back of each A4 sheet.", per: "page" },
      { key: "print_bw_a3", art: "a3", name: "Black & white print, A3", text: "Twice the size of A4, for drawings, plans and large tables.", per: "page" },
      { key: "print_color_a3", art: "color", name: "Colour print, A3", text: "Large colour prints for posters, charts and project work.", per: "page" },
      { key: "print_bw_legal", art: "bw", name: "Black & white print, Legal", text: "Longer paper used for agreements, affidavits and court papers.", per: "page" },
    ],
  },
  {
    title: "Lamination",
    items: [
      { key: "lam_id", art: "idcard", name: "ID card lamination", text: "A clear, sealed cover for Aadhaar, PAN and other ID cards.", per: "card" },
      { key: "lam_a4", art: "lamination", name: "A4 lamination", text: "Protects one A4 sheet from water, dirt and tearing.", per: "sheet" },
      { key: "lam_certificate", art: "lamination", name: "Certificate lamination", text: "Thicker lamination for mark sheets and certificates.", per: "sheet" },
    ],
  },
  {
    title: "Binding & finishing",
    items: [
      { key: "spiral", art: "spiral", name: "Spiral binding", text: "Plastic coil with covers. Opens flat, good for notes and reports.", per: "book" },
      { key: "soft_bind", art: "book", name: "Soft binding", text: "Glued spine with a thick paper cover, for records and theses.", per: "book" },
      { key: "hard_bind", art: "book", name: "Hard binding, project book", text: "Stiff cover for final-year project books and dissertations.", per: "book" },
      { key: "thermal", art: "book", name: "Thermal binding", text: "Pages held by heated glue inside a neat cover.", per: "book" },
      { key: "staple", art: "staple", name: "Stapling", text: "Pages of one document stapled together at the corner.", per: "copy" },
    ],
  },
  {
    title: "Photos",
    items: [
      { key: "passport", art: "photos", name: "Passport size photos, 8 pcs", text: "A set of 8 on photo paper, for forms and applications.", per: "set" },
      { key: "stamp_photo", art: "photos", name: "Stamp size photos, 16 pcs", text: "A set of 16 small photos on photo paper.", per: "set" },
      { key: "photo_4x6", art: "photo", name: "Photo print, 4×6 inch", text: "Standard album size on photo paper.", per: "photo" },
      { key: "photo_a4", art: "photo", name: "Photo print, A4 glossy", text: "A full A4 photo on glossy paper, good for framing.", per: "photo" },
    ],
  },
  {
    title: "Scanning, cards & other work",
    items: [
      { key: "scan", art: "scan", name: "Scanning", text: "Paper documents scanned and sent to your WhatsApp or email.", per: "page" },
      { key: "photocopy", art: "duplex", name: "Photocopy", text: "Copies of a paper document you bring to the shop.", per: "page" },
      { key: "pvc_card", art: "card", name: "PVC card print", text: "Your own ID printed on a wallet-size plastic card.", per: "card" },
      { key: "typing", art: "typing", name: "Typing", text: "Handwritten or printed pages typed and formatted.", per: "page" },
      { key: "visiting_cards", art: "card", name: "Visiting cards, 100 pcs", text: "Business cards printed on thick card.", per: "set" },
      { key: "rubber_stamp", art: "stamp", name: "Rubber stamp", text: "Made to order with your name, business or address.", per: "stamp" },
    ],
  },
];

/** Prices shops charge right now: lowest and highest for each service. */
const livePrices = unstable_cache(
  async () => {
    const { data, error } = await supabaseAdmin().from("services").select("key,price").eq("is_active", true).gt("price", 0).limit(1000);
    if (error) throw new Error(error.message);
    const out: Record<string, [number, number]> = {};
    for (const { key, price } of data ?? []) {
      if (!key) continue;
      const p = Number(price);
      const r = out[key];
      out[key] = r ? [Math.min(r[0], p), Math.max(r[1], p)] : [p, p];
    }
    return out;
  },
  ["service-prices"],
  { revalidate: 300 }
);

export default async function Services() {
  const prices = await livePrices().catch(() => ({}) as Record<string, [number, number]>);
  return (
    <div className="min-h-dvh bg-paper flex flex-col">
      <SiteHeader />
      <main className="flex-1 mx-auto w-full max-w-5xl px-4 sm:px-6 py-10">
        <h1 className="text-3xl sm:text-4xl font-bold text-ink">Printing services &amp; prices</h1>
        <p className="mt-3 text-ink-2 max-w-2xl">
          Each shop chooses what it offers and sets its own prices. The prices here are what shops on Xero charge today. You see the exact total before you order.
        </p>
        <nav className="mt-5 flex flex-wrap gap-2">
          {GROUPS.map((g, i) => (
            <a key={g.title} href={`#group-${i}`} className="chip">{g.title}</a>
          ))}
        </nav>
        {GROUPS.map((g, i) => (
          <section key={g.title} id={`group-${i}`} className="mt-10 scroll-mt-6">
            <h2 className="text-xl font-bold text-ink">{g.title}</h2>
            <ul className="mt-4 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
              {g.items.map((it) => {
                const p = prices[it.key];
                return (
                  <li key={it.key} className="card p-3 flex flex-col">
                    <ServiceArt kind={it.art} label={it.name} />
                    <h3 className="mt-3 font-semibold text-ink leading-snug">{it.name}</h3>
                    <p className="mt-1 text-sm text-muted flex-1">{it.text}</p>
                    <p className="mt-3 text-ink font-semibold">
                      {p ? (
                        <>
                          {p[0] === p[1] ? rupees(p[0]) : `${rupees(p[0])} – ${rupees(p[1])}`}
                          <span className="font-normal text-sm text-muted"> / {it.per}</span>
                        </>
                      ) : (
                        <span className="font-normal text-sm text-muted">Ask your shop for the price</span>
                      )}
                    </p>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        <div className="mt-12 rounded-3xl bg-ink text-white p-7 flex flex-wrap items-center gap-5">
          <p className="flex-1 min-w-[240px] font-display text-2xl font-semibold">Choose a shop to see its price list and order</p>
          <Link href="/shops" className="btn-primary btn-lg">Find a shop near me</Link>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
