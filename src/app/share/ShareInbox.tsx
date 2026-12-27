"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, FileText, ImageIcon, Loader2, MapPin, ShieldCheck, Store } from "lucide-react";
import { Logo } from "@/components/Logo";
import { clearSharedFiles, lastShop, sharedFiles } from "@/lib/share-inbox";

/** Where files land after "Share → Xero". Pick the shop, and they're added to the order by themselves. */
export function ShareInbox() {
  const [files, setFiles] = useState<File[] | null>(null);
  const [last, setLast] = useState<ReturnType<typeof lastShop>>(null);
  useEffect(() => {
    sharedFiles().then(setFiles);
    setLast(lastShop());
  }, []);

  return (
    <main className="min-h-dvh bg-paper">
      <header className="mx-auto max-w-lg px-4 h-16 flex items-center">
        <Logo />
      </header>
      <div className="mx-auto max-w-lg px-4 pb-10 space-y-4">
        {files === null ? (
          <div className="grid place-items-center py-20">
            <Loader2 className="animate-spin text-brand" />
          </div>
        ) : files.length === 0 ? (
          <section className="card p-5">
            <h1 className="text-2xl font-bold">No files came through</h1>
            <p className="mt-2 text-ink-2">
              Go back to WhatsApp and share them to Xero once more. If it still doesn&apos;t work, open the shop and tap Files.
            </p>
            <Link href={last?.href ?? "/shops"} className="btn-primary w-full mt-4">
              {last ? `Open ${last.name}` : "Find a shop"} <ArrowRight size={18} />
            </Link>
          </section>
        ) : (
          <>
            <section className="card p-5">
              <h1 className="text-2xl font-bold">
                {files.length} file{files.length > 1 ? "s" : ""} ready to print
              </h1>
              <ul className="mt-3 divide-y divide-line">
                {files.map((f, i) => (
                  <li key={i} className="flex items-center gap-3 py-2 text-sm">
                    {f.type.startsWith("image/") ? <ImageIcon size={16} className="text-muted" /> : <FileText size={16} className="text-muted" />}
                    <span className="truncate flex-1">{f.name}</span>
                    <span className="text-muted">{size(f.size)}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 flex items-center gap-2 text-xs text-muted">
                <ShieldCheck size={14} className="text-brand" /> Still only on your phone. Nothing is sent until you order.
              </p>
            </section>

            <h2 className="font-semibold px-1">Where do you want to print?</h2>
            {last && (
              <Link href={last.href} className="btn-primary btn-lg w-full justify-between">
                <span className="flex items-center gap-3 min-w-0">
                  <Store size={20} className="shrink-0" /> <span className="truncate">{last.name}</span>
                </span>
                <ArrowRight size={18} className="shrink-0" />
              </Link>
            )}
            <Link href="/shops" className={`${last ? "btn-ghost" : "btn-primary"} btn-lg w-full justify-between`}>
              <span className="flex items-center gap-3">
                <MapPin size={20} /> {last ? "Another shop near me" : "Find a shop near me"}
              </span>
              <ArrowRight size={18} />
            </Link>
            <p className="text-center text-sm text-muted">At a shop now? Scan its Xero QR and your files will be waiting there.</p>
            <button
              className="block mx-auto text-sm text-muted underline underline-offset-2"
              onClick={async () => {
                await clearSharedFiles();
                setFiles([]);
              }}
            >
              Remove these files
            </button>
          </>
        )}
      </div>
    </main>
  );
}

const size = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
