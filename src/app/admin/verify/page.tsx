import { requireAdmin } from "@/lib/admin-data";
import { VerifyAdmin } from "./VerifyAdmin";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin verification", robots: { index: false } };

export default async function Page() {
  await requireAdmin({ mfa: false });
  return <VerifyAdmin />;
}
