import type { Metadata } from "next";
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
  return <OrderStatus id={id} token={t ?? ""} />;
}
