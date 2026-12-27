"use client";

import { useEffect, useState } from "react";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
let installEvent: InstallEvent | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((f) => f());

/** Sits in the page layout: gets the phone ready to receive files shared from WhatsApp. */
export function ShareSetup() {
  useEffect(() => {
    navigator.serviceWorker?.register("/sw.js").catch(() => {});
    const onPrompt = (e: Event) => {
      e.preventDefault(); // we show our own button instead of the browser's banner
      installEvent = e as InstallEvent;
      tell();
    };
    const onInstalled = () => {
      installEvent = null;
      try {
        localStorage.setItem("xero_added", "1");
      } catch {}
      tell();
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  return null;
}

export type Phone = "android" | "iphone" | "computer";

export function useShareSetup() {
  const [phone, setPhone] = useState<Phone>("android");
  const [added, setAdded] = useState(false);
  const [canAdd, setCanAdd] = useState(false);

  useEffect(() => {
    const ua = navigator.userAgent;
    setPhone(/iphone|ipad|ipod/i.test(ua) ? "iphone" : /android/i.test(ua) ? "android" : "computer");
    const read = () => {
      setCanAdd(!!installEvent);
      let saved = false;
      try {
        saved = localStorage.getItem("xero_added") === "1";
      } catch {}
      // if the browser offers to add it, it isn't added (any more)
      setAdded(!installEvent && (saved || matchMedia("(display-mode: standalone)").matches));
    };
    read();
    listeners.add(read);
    return () => void listeners.delete(read);
  }, []);

  const add = async () => {
    if (!installEvent) return;
    await installEvent.prompt();
    await installEvent.userChoice.catch(() => null);
    installEvent = null;
    tell();
  };
  return { phone, added, canAdd, add };
}
