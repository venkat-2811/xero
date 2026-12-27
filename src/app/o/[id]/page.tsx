import type { Metadata } from "next";
import { getOrderView } from "@/lib/data";
import OrderStatus from "./OrderStatus";

export const metadata: Metadata = { title: "Your order", robots: { index: false } };

export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ t?: string }>;
}) {
  const { id } = await params;
  const { t } = await searchParams;
  // the first view comes with the page; after that the page keeps itself up to date
  const first = await getOrderView(id, t ?? null).catch(() => null);
  return <OrderStatus id={id} token={t ?? ""} first={first} />;
}
