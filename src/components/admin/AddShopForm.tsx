"use client";

import { cleanPhone } from "@/lib/phone";
import Link from "next/link";
import { useActionState, useState } from "react";
import { CheckCircle2, Loader2, LocateFixed } from "lucide-react";
import { addShop } from "@/app/admin/actions";
import { SendLink } from "./LoginLink";

const EMPTY = { name: "", owner_name: "", phone: "", email: "", address: "", area: "", city: "Hyderabad", hours: "9 AM – 9 PM", upi_id: "", plan: "later" };

export function AddShopForm() {
  const [state, action, pending] = useActionState(addShop, {});
  const [f, setF] = useState(EMPTY); // kept here so a mistake doesn't clear the form
  const [loc, setLoc] = useState<{ lat: number; lng: number } | null>(null);
  const [locMsg, setLocMsg] = useState("");
  const bind = (k: keyof typeof EMPTY) => ({
    name: k,
    value: f[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value }),
  });

  if (state.shopId) {
    return (
      <section className="card p-5 space-y-4 max-w-2xl">
        <p className="flex items-center gap-2 text-lg font-semibold">
          <CheckCircle2 className="text-brand" /> {f.name} is added
        </p>
        {state.link ? (
          <>
            <p className="text-sm text-ink-2">Now send {f.owner_name} the link to choose a password. Then they set their own prices, and customers can start ordering.</p>
            <SendLink link={state.link} phone={cleanPhone(f.phone)} shopName={f.name} ownerName={f.owner_name} />
          </>
        ) : (
          <p className="text-sm text-ink-2">Open the shop and press “New password link” to invite the owner.</p>
        )}
        <div className="flex flex-wrap gap-2 border-t border-line pt-4">
          <Link href={`/admin/shops/${state.shopId}`} className="btn-ghost h-10 text-sm">
            Open this shop
          </Link>
          <button type="button" onClick={() => location.reload()} className="btn-ghost h-10 text-sm">
            Add another
          </button>
        </div>
      </section>
    );
  }

  return (
    <form action={action} className="card p-5 space-y-4 max-w-2xl">
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Shop name" {...bind("name")} placeholder="Sai Xerox" required />
        <Field label="Owner's name" {...bind("owner_name")} required />
        <Field label="Phone (WhatsApp)" {...bind("phone")} inputMode="tel" placeholder="10-digit number" required />
        <Field label="Email (used to log in)" {...bind("email")} type="email" autoCapitalize="off" required />
      </div>
      <Field label="Address" {...bind("address")} placeholder="Shop no, street, landmark" required />
      <div className="grid sm:grid-cols-3 gap-3">
        <Field label="Area" {...bind("area")} placeholder="Vanasthalipuram" required />
        <Field label="City" {...bind("city")} required />
        <Field label="Timings" {...bind("hours")} />
      </div>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Shop's UPI ID (can be added later)" {...bind("upi_id")} placeholder="98xxxxxxxx@ybl" autoCapitalize="off" />
        <label className="block">
          <span className="label">Plan after the free week</span>
          <select className="input" {...bind("plan")}>
            <option value="later">Owner chooses after the trial</option>
            <option value="commission">5% of each order</option>
            <option value="monthly">₹1,999 per month</option>
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-3">
        <p className="flex-1 min-w-[200px] text-sm text-ink-2">
          {locMsg || (loc ? "Location saved." : "Are you at the shop now? Save its location so nearby customers can find it.")}
        </p>
        <button
          type="button"
          className="btn-ghost h-10 text-sm"
          onClick={() => {
            setLocMsg("Finding location…");
            navigator.geolocation.getCurrentPosition(
              (p) => {
                setLoc({ lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6) });
                setLocMsg("");
              },
              () => setLocMsg("Couldn't get the location. The owner can add it later."),
              { enableHighAccuracy: true, timeout: 15000 }
            );
          }}
        >
          <LocateFixed size={16} /> Use my location
        </button>
        {loc && (
          <>
            <input type="hidden" name="lat" value={loc.lat} />
            <input type="hidden" name="lng" value={loc.lng} />
          </>
        )}
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
      <button className="btn-primary btn-lg" disabled={pending}>
        {pending && <Loader2 size={18} className="animate-spin" />} Add shop
      </button>
    </form>
  );
}

function Field({ label, ...rest }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <input className="input" {...rest} />
    </label>
  );
}
