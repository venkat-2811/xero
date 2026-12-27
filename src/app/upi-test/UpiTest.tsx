"use client";

import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";

// Temporary: finds out which links open each UPI app (or its scanner) on real phones. No payment details in any of them.
const launcher = (pkg: string) => `intent:#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=${pkg};end`;
const APPS = [
  { app: "Google Pay", links: ["tez://", "gpay://", "tez://upi/scan", launcher("com.google.android.apps.nbu.paisa.user")] },
  { app: "PhonePe", links: ["phonepe://", "phonepe://scan", "phonepe://qrscan", launcher("com.phonepe.app")] },
  { app: "Paytm", links: ["paytmmp://", "paytmmp://scanner", "paytmmp://cash_wallet?featuretype=scanner", launcher("net.one97.paytm")] },
];
const ANSWERS = ["Scanner opened", "Only app opened", "Error or nothing"];
const KEY = "xero_upi_test";

export default function UpiTest() {
  const [got, setGot] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    try {
      setGot(JSON.parse(localStorage.getItem(KEY) || "{}")); // the browser may reload while the app is open
    } catch {}
  }, []);
  const answer = (id: string, a: string) => {
    const next = { ...got, [id]: a };
    setGot(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {}
  };
  const report = () =>
    [...APPS.flatMap(({ app, links }) => links.map((_, i) => `${app} ${i + 1}: ${got[`${app} ${i + 1}`] ?? "-"}`)), navigator.userAgent].join("\n");

  return (
    <main className="mx-auto max-w-md px-4 py-6 space-y-5">
      <div>
        <h1 className="text-2xl font-bold">UPI app test</h1>
        <p className="mt-1 text-sm text-ink-2">Tap each Open button, see what happens, come back and mark it. Nothing here can take money. Skip apps you don&apos;t have.</p>
      </div>
      {APPS.map(({ app, links }) => (
        <section key={app} className="card p-4 space-y-4">
          <h2 className="font-semibold">{app}</h2>
          {links.map((href, i) => {
            const id = `${app} ${i + 1}`;
            return (
              <div key={id} className="space-y-2">
                <a href={href} className="btn-dark w-full">
                  Open {id}
                </a>
                <div className="grid grid-cols-3 gap-1.5">
                  {ANSWERS.map((a) => (
                    <button key={a} data-on={got[id] === a} className="chip h-auto py-2 text-xs leading-tight" onClick={() => answer(id, a)}>
                      {a}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </section>
      ))}
      <button
        className="btn-primary btn-lg w-full"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(report());
            setCopied(true);
          } catch {
            window.prompt("Copy this:", report());
          }
        }}
      >
        {copied ? <Check size={18} /> : <Copy size={18} />} {copied ? "Copied. Paste it in the chat" : "Copy results"}
      </button>
    </main>
  );
}
