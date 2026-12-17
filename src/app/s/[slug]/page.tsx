import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getQueueCounts, getServices, getShopBySlug, getShopPaymentMethods } from "@/lib/data";
import { isShopPaused } from "@/lib/billing";
import OrderBuilder from "./OrderBuilder";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ src?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const shop = await getShopBySlug((await params).slug);
  return { title: shop ? `Print at ${shop.name}` : "Shop not found" };
}

export default async function ShopPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { src } = await searchParams;
  const shop = await getShopBySlug(slug);
  if (!shop) notFound();
  const [services, queues, payments, paused] = await Promise.all([
    getServices(shop.id),
    getQueueCounts([shop.id]),
    getShopPaymentMethods(shop.id),
    isShopPaused(shop.id),
  ]);
  return (
    <OrderBuilder
      shop={shop}
      services={services}
      inQueue={queues[shop.id] ?? 0}
      walkin={src === "qr"}
      paymentMethods={payments}
      paused={paused}
    />
  );
}
