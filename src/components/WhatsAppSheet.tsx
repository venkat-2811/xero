"use client";

import { CheckCircle2, FolderOpen, Share2 } from "lucide-react";
import { Sheet } from "./Sheet";
import { useShareSetup } from "./ShareSetup";

export function WhatsAppSheet({ open, onClose, onPickFiles }: { open: boolean; onClose: () => void; onPickFiles: () => void }) {
  const { phone, added, canAdd, add } = useShareSetup();
  return (
    <Sheet open={open} onClose={onClose} title="Files from WhatsApp">
      {phone === "iphone" ? (
        <>
          <Steps
            items={[
              "In WhatsApp, open the PDF or photo",
              <>Tap the <b>Share</b> icon, then <b>Save to Files</b></>,
              "Come back here and tap the button below",
            ]}
          />
          <p className="mt-3 text-xs text-muted">iPhones don&apos;t let websites appear in the WhatsApp share list yet, so this is the quickest way.</p>
        </>
      ) : phone === "android" ? (
        <>
          {added ? (
            <p className="mb-4 flex items-center gap-2 rounded-xl bg-mint px-3 py-2.5 text-sm font-medium text-brand-dark">
              <CheckCircle2 size={18} /> Xero is in your share list
            </p>
          ) : (
            <div className="mb-4 rounded-xl border border-brand/30 bg-mint-2 p-4">
              <p className="font-semibold">Do this once</p>
              <p className="mt-0.5 text-sm text-ink-2">Add the Xero icon to your phone. It&apos;s still a website and takes almost no space.</p>
              {canAdd ? (
                <button className="btn-primary w-full mt-3" onClick={add}>
                  <Share2 size={18} /> Add Xero to my share list
                </button>
              ) : (
                <p className="mt-2 text-sm">
                  In Chrome, tap <b>⋮</b> at the top right, then <b>Add to Home screen</b> → <b>Install</b>.
                </p>
              )}
            </div>
          )}
          <p className="font-semibold">Then, any time</p>
          <Steps
            items={[
              "In WhatsApp, press and hold a PDF or photo",
              "Tap the others you want too",
              <>Tap <b>Share</b> and choose <b>Xero</b></>,
              "They open here, ready to print",
            ]}
          />
          <p className="mt-4 text-sm text-muted">In a hurry? Files you&apos;ve already opened in WhatsApp are usually under Files → Recent.</p>
        </>
      ) : (
        <Steps items={["Open WhatsApp Web and download the files", "Pick them with the button below"]} />
      )}
      <button
        className="btn-ghost w-full mt-4"
        onClick={() => {
          onClose();
          onPickFiles();
        }}
      >
        <FolderOpen size={18} /> Choose from my files
      </button>
    </Sheet>
  );
}

function Steps({ items }: { items: React.ReactNode[] }) {
  return (
    <ol className="mt-2 space-y-2.5">
      {items.map((x, i) => (
        <li key={i} className="flex items-start gap-3 text-[15px]">
          <span className="grid place-items-center size-6 shrink-0 rounded-full bg-ink text-white text-xs font-bold">{i + 1}</span>
          <span>{x}</span>
        </li>
      ))}
    </ol>
  );
}
