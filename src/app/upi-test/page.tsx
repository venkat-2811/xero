import type { Metadata } from "next";
import UpiTest from "./UpiTest";

export const metadata: Metadata = { title: "UPI app test", robots: { index: false } };

export default function Page() {
  return <UpiTest />;
}
