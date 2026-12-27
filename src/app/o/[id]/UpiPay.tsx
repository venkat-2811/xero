"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Download, Store } from "lucide-react";
import { rupees } from "@/lib/pricing";

/** UPI apps refuse a QR picked from the gallery above this amount. */
const GALLERY_LIMIT = 2000;

/**
 * Paying the shop's own UPI ID. There is deliberately no "open my UPI app" link: NPCI makes UPI apps
 * refuse payments to personal and small-shop UPI IDs that start from a link on a website.
 */
export function UpiPay({ upiId, shopName, total, walkin }: { upiId: string; shopName: string; total: number; walkin: boolean }) {
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState<"id" | "amount" | null>(null);
  const [saved, setSaved] = useState(false);
  const amount = Number(total).toFixed(2);
  const gallery = total <= GALLERY_LIMIT;

  useEffect(() => {
    // the same few fields a UPI app puts in a personal "receive money" QR
    const text = `upi://pay?pa=${encodeURIComponent(upiId).replace("%40", "@")}&pn=${encodeURIComponent(shopName)}&am=${amount}&cu=INR`;
    import("qrcode").then((m) => m.default.toDataURL(text, { margin: 3, width: 720, errorCorrectionLevel: "M" })).then(setQr).catch(() => {});
  }, [upiId, shopName, amount]);

  const copy = async (what: "id" | "amount", text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      return void window.prompt("Copy this:", text);
    }
    setCopied(what);
    setTimeout(() => setCopied(null), 2000);
  };

  const save = async () => {
    const name = `UPI QR ${rupees(total).replace(/[^\d.]/g, "")}.png`;
    const file = new File([await (await fetch(qr)).blob()], name, { type: "image/png" });
    // iPhones only put a picture in Photos through the share menu
    if (/iphone|ipad|ipod/i.test(navigator.userAgent) && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
      } catch {
        return; // closed the menu
      }
    } else {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(file);
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
    }
    setSaved(true);
  };

  return (
    <div className="mt-3 space-y-3">
      {walkin && (
        <div className="rounded-xl bg-mint-2 border border-brand/20 p-3 flex gap-3">
          <Store size={20} className="text-brand-dark shrink-0 mt-0.5" />
          <p className="text-sm text-ink-2">
            <b className="text-ink">Easiest: scan the UPI QR on the shop&apos;s counter</b> with GPay, PhonePe or any UPI app and pay <b>{rupees(total)}</b>.
          </p>
        </div>
      )}

      {gallery && (
        <div className="rounded-xl border border-line p-3">
          <p className="text-sm font-semibold">{walkin ? "Or pay from this phone" : "Pay from this phone"}</p>
          <div className="mt-2 flex items-center gap-3">
            {qr ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qr} alt={`UPI QR to pay ${rupees(total)}`} decoding="async" className="size-32 rounded-lg border border-line" />
            ) : (
              <span className="size-32 rounded-lg bg-line/60 animate-pulse" />
            )}
            <ol className="flex-1 text-sm text-ink-2 space-y-1 list-decimal pl-4">
              <li>Tap Save QR</li>
              <li>Open your UPI app and tap Scan</li>
              <li>Choose the picture from your gallery</li>
            </ol>
          </div>
          <button className="btn-primary w-full mt-3" onClick={save} disabled={!qr}>
            {saved ? <Check size={18} /> : <Download size={18} />} {saved ? "QR saved. Now open your UPI app" : `Save QR for ${rupees(total)}`}
          </button>
        </div>
      )}

      <div className="rounded-xl border border-line p-3">
        <p className="text-sm font-semibold">{gallery ? "Or send to the shop's UPI ID" : "Send to the shop's UPI ID"}</p>
        <div className="mt-2 space-y-2">
          <CopyRow value={upiId} done={copied === "id"} label="Copy UPI ID" onCopy={() => copy("id", upiId)} />
          <CopyRow value={rupees(total)} done={copied === "amount"} label="Copy amount" onCopy={() => copy("amount", amount)} />
        </div>
        <p className="mt-2 text-xs text-muted">In your UPI app choose “Pay UPI ID”, paste it, and check the name before you pay.</p>
      </div>
    </div>
  );
}

function CopyRow({ value, label, done, onCopy }: { value: string; label: string; done: boolean; onCopy: () => void }) {
  return (
    <button onClick={onCopy} aria-label={label} className="w-full flex items-center gap-3 rounded-lg bg-paper border border-line px-3 h-11 text-left">
      <span className="flex-1 min-w-0 truncate font-medium text-ink">{value}</span>
      <span className="inline-flex items-center gap-1 text-sm font-semibold text-brand-dark">
        {done ? <Check size={15} /> : <Copy size={15} />} {done ? "Copied" : "Copy"}
      </span>
    </button>
  );
}
