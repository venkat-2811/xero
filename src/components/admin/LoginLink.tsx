"use client";

import { useState } from "react";
import { Check, Copy, KeyRound, Loader2, MessageCircle } from "lucide-react";
import { newLoginLink } from "@/app/admin/actions";

export function SendLink({ link, phone, shopName, ownerName }: { link: string; phone: string; shopName: string; ownerName: string }) {
  const [copied, setCopied] = useState(false);
  const text = `Namaste ${ownerName}, ${shopName} is ready on Xero. Your first 7 days are free.\n\nOpen this link to choose your password (works for 1 hour):\n${link}`;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <a className="btn-primary h-10 text-sm" href={`https://wa.me/91${phone}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">
          <MessageCircle size={16} /> Send on WhatsApp
        </a>
        <button
          type="button"
          className="btn-ghost h-10 text-sm"
          onClick={async () => {
            await navigator.clipboard.writeText(link);
            setCopied(true);
          }}
        >
          {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? "Copied" : "Copy link"}
        </button>
      </div>
      <p className="text-xs text-muted">Send it only to the owner. Anyone with this link can log in as this shop until it&apos;s used or an hour passes.</p>
    </div>
  );
}

export function LoginLink({ shopId, phone, shopName, ownerName }: { shopId: string; phone: string; shopName: string; ownerName: string }) {
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  if (link) return <SendLink link={link} phone={phone} shopName={shopName} ownerName={ownerName} />;
  return (
    <div>
      <button
        className="btn-ghost h-9 text-sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setErr("");
          const r = await newLoginLink(shopId);
          setBusy(false);
          if (r.link) setLink(r.link);
          else setErr(r.error ?? "Couldn't make a link.");
        }}
      >
        {busy ? <Loader2 size={16} className="animate-spin" /> : <KeyRound size={16} />} New password link
      </button>
      {err && <p className="mt-1 text-xs text-danger">{err}</p>}
    </div>
  );
}
