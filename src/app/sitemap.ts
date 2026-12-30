import type { MetadataRoute } from "next";
import { fetchAll } from "@/lib/parallel";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
const BASE = "https://xero.fndora.com";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages = ["", "/shops", "/services", "/partner-shops", "/about", "/contact", "/terms", "/privacy", "/refunds"].map((p) => ({ url: BASE + p }));
  const shops = await fetchAll<{ slug: string }>((a, b) =>
    supabaseAdmin().from("shops").select("slug").order("slug").range(a, b)
  ).catch(() => []);
  return [...pages, ...shops.map((s) => ({ url: `${BASE}/s/${s.slug}` }))];
}
