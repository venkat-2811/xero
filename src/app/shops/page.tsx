import type { Metadata } from "next";
import ShopFinder from "./ShopFinder";

export const metadata: Metadata = { title: "Xerox shops near you" };

export default function ShopsPage() {
  return <ShopFinder />;
}
