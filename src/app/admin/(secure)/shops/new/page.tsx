import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { H } from "@/components/admin/ui";
import { AddShopForm } from "@/components/admin/AddShopForm";

export default function NewShop() {
  return (
    <>
      <Link href="/admin/shops" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft size={15} /> All shops
      </Link>
      <H title="Add a shop" sub="You fill this in, the owner only chooses a password. The first 7 days are free." />
      <AddShopForm />
    </>
  );
}
