import { OwnerProvider } from "./OwnerContext";

export const metadata = { title: "Shop dashboard", robots: { index: false } };

export default function OwnerLayout({ children }: { children: React.ReactNode }) {
  return <OwnerProvider>{children}</OwnerProvider>;
}
