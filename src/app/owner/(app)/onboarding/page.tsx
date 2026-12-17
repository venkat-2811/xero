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
        We&apos;ve added common services with typical Hyderabad prices — you can change every price next.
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
