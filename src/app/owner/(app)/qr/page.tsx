"use client";

import "@fontsource/noto-sans-telugu/telugu-400.css";
import "@fontsource/noto-sans-telugu/telugu-600.css";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Copy, Download, Printer, Share2 } from "lucide-react";
import { LogoMark } from "@/components/Logo";
import { useShop } from "../OwnerContext";

export default function QrPage() {
  const shop = useShop();
  const [origin, setOrigin] = useState("");
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => setOrigin(location.origin), []);
  const walkinUrl = origin && `${origin}/s/${shop.slug}?src=qr`;
  const shareUrl = origin && `${origin}/s/${shop.slug}`;

  useEffect(() => {
    if (walkinUrl)
      QRCode.toDataURL(walkinUrl, { margin: 1, width: 900, errorCorrectionLevel: "M", color: { dark: "#0F1729", light: "#FFFFFF" } }).then(setQr);
  }, [walkinUrl]);

  return (
    <div className="mx-auto max-w-5xl px-4 py-6">
      <style>{`@media print { @page { size: A4; margin: 0 } body * { visibility: hidden } .poster, .poster * { visibility: visible } .poster { position: fixed; inset: 0; width: 210mm; height: 297mm; margin: 0; border: 0 !important; border-radius: 0 !important; box-shadow: none !important; } }`}</style>
      <div className="grid lg:grid-cols-[1fr_380px] gap-6 items-start">
        {/* A4 poster preview */}
        <div className="poster mx-auto w-full max-w-[560px] aspect-[210/297] bg-white rounded-2xl border border-line shadow-[var(--shadow-card)] overflow-hidden flex flex-col">
          <div className="bg-ink text-white px-[7%] pt-[7%] pb-[6%] text-center relative overflow-hidden">
            <div className="absolute -left-16 -bottom-20 size-56 rounded-full bg-brand/25 blur-2xl" />
            <div className="relative flex items-center justify-center gap-2">
              <LogoMark size={34} inverse />
              <span className="font-display text-[28px] font-semibold tracking-[-0.04em]">xero</span>
            </div>
            <p className="relative mt-[4%] font-display font-bold leading-[0.95] text-[clamp(34px,8vw,58px)]">
              Scan. Print. <span className="text-brand-2">Go.</span>
            </p>
            <p className="relative mt-2 text-slate-300 text-[clamp(12px,2.4vw,16px)]">No WhatsApp. No waiting at the counter.</p>
          </div>
          <div className="flex-1 flex flex-col items-center justify-center px-[8%] py-[4%]">
            <div className="rounded-3xl border-[3px] border-ink p-3 bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {qr && <img src={qr} alt="Shop QR" className="w-[min(62vw,300px)] aspect-square" />}
            </div>
            <p className="mt-4 font-display text-[clamp(20px,4.4vw,30px)] font-bold text-center leading-tight">{shop.name}</p>
            <p className="mt-1 text-[clamp(13px,2.6vw,17px)] text-ink-2 text-center" style={{ fontFamily: '"Noto Sans Telugu", var(--font-inter), sans-serif' }}>
              స్కాన్ చేయండి, ప్రింట్ తీసుకోండి · स्कैन करें, प्रिंट लें
            </p>
          </div>
          <div className="grid grid-cols-3 border-t border-line text-center text-[clamp(10px,2vw,13px)]">
            {[
              ["1", "Scan this QR"],
              ["2", "Add your files"],
              ["3", "Pay & watch the queue"],
            ].map(([n, t]) => (
              <div key={n} className="py-[5%] px-2 border-r last:border-r-0 border-line">
                <span className="inline-grid place-items-center size-6 rounded-full bg-brand text-white font-bold text-xs">{n}</span>
                <p className="mt-1 font-semibold text-ink">{t}</p>
              </div>
            ))}
          </div>
          <p className="bg-mint text-brand-dark text-center py-2 text-[clamp(10px,1.8vw,12px)] font-medium">
            🔒 Your files are deleted automatically after printing
          </p>
        </div>

        {/* Actions */}
        <div className="space-y-4 no-print">
          <div className="card p-5">
            <h1 className="text-xl font-bold">Your shop QR</h1>
            <p className="mt-1 text-sm text-muted">Print this poster and stick it on your counter. Customers scan it to send you prints.</p>
            <button className="btn-primary btn-lg w-full mt-4" onClick={() => window.print()}>
              <Printer size={18} /> Print poster (A4)
            </button>
            <a className="btn-ghost w-full mt-2" href={qr} download={`xero-qr-${shop.slug}.png`}>
              <Download size={16} /> Download QR image
            </a>
          </div>
          <div className="card p-5">
            <h2 className="font-semibold">Link for orders from home</h2>
            <p className="mt-1 text-sm text-muted">Share on WhatsApp status, Google Maps listing or with regular customers.</p>
            <div className="mt-3 rounded-lg bg-paper border border-line px-3 py-2 text-sm break-all">{shareUrl}</div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                className="btn-ghost"
                onClick={async () => {
                  await navigator.clipboard.writeText(shareUrl);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
              >
                <Copy size={16} /> {copied ? "Copied" : "Copy"}
              </button>
              <a
                className="btn-ghost"
                target="_blank"
                rel="noreferrer"
                href={`https://wa.me/?text=${encodeURIComponent(`Send your prints to ${shop.name} from your phone, pay online and just collect 👉 ${shareUrl}`)}`}
              >
                <Share2 size={16} /> WhatsApp
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
