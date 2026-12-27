import type { Metadata } from "next";
import { ShareInbox } from "./ShareInbox";

export const metadata: Metadata = { title: "Print shared files", robots: { index: false } };

export default function Page() {
  return <ShareInbox />;
}
