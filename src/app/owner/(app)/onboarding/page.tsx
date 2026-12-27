"use client";

import { useRouter } from "next/navigation";
import { useOwner } from "../OwnerContext";
import { ShopForm } from "../ShopForm";

export default function Onboarding() {
  const { user, setShop } = useOwner();
  const router = useRouter();
  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <h1 className="text-3xl font-bold">Set up your shop</h1>
      <p className="mt-1 text-muted">
        Takes 3 minutes. Next, you&apos;ll set your own price for prints and every other service.
      </p>
      <div className="mt-6">
        <ShopForm
          initial={null}
          userId={user.id}
          submitLabel="Create my shop"
          onSaved={(s) => {
            setShop(s);
            router.replace("/owner/services?welcome=1");
          }}
        />
      </div>
    </div>
  );
}
