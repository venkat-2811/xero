import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getShopLive, getShopPage } from "@/lib/data";
import OrderBuilder from "./OrderBuilder";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ src?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = await getShopPage((await params).slug);
  if (!page) return { title: "Shop not found" };
  const { name, area, city, slug } = page.shop;
  const place = [area, city].filter(Boolean).join(", ");
  return {
    title: `${name}${area ? `, ${area}` : ""} · Print online`,
    description: `Send your documents to ${name}${place ? ` in ${place}` : ""}. See the price, order online and collect your prints without waiting in line.`,
    alternates: { canonical: `/s/${slug}` },
  };
}

export default async function ShopPage({ params, searchParams }: Props) {
  const [{ slug }, { src }] = await Promise.all([params, searchParams]);
  const [page, live] = await Promise.all([getShopPage(slug), getShopLive(slug)]);
  if (!page || !live) notFound();
  return (
    <OrderBuilder
      shop={{ ...page.shop, is_open: live.is_open }}
      services={page.services}
      inQueue={live.in_queue}
      walkin={src === "qr"}
      paymentMethods={page.payments}
      paused={live.paused}
    />
  );
}
