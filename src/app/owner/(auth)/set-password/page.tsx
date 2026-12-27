"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/browser";

/** Opened from the link Xero sends to a new shop owner. The one-time code is after the # so it never reaches server logs. */
export default function SetPassword() {
  const router = useRouter();
  const [code, setCode] = useState<string | null>(null);
  const [verified, setVerified] = useState(false);
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => setCode(location.hash.slice(1)), []);

  if (code === null) return null;
  if (!code) {
    return (
      <>
        <h1 className="text-3xl font-bold">This link is incomplete</h1>
        <p className="mt-2 text-muted">Open the full link from WhatsApp, or ask Xero for a new one.</p>
        <Link href="/owner/login" className="btn-ghost mt-6">
          Go to login
        </Link>
      </>
    );
  }
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setErr("");
        setBusy(true);
        const sb = supabaseBrowser();
        if (!verified) {
          const { error } = await sb.auth.verifyOtp({ token_hash: code, type: "recovery" });
          if (error) {
            setErr("This link was already used or is over an hour old. Ask Xero for a new one.");
            setBusy(false);
            return;
          }
          setVerified(true); // the code works once; a second try only needs the new password
          history.replaceState(null, "", location.pathname);
        }
        const { error } = await sb.auth.updateUser({ password: pw });
        if (error) {
          setErr(/weak|short|characters/i.test(error.message) ? "Choose a stronger password, 8 letters or more." : "Couldn't save the password. Try again.");
          setBusy(false);
          return;
        }
        router.replace("/owner");
        router.refresh();
      }}
    >
      <h1 className="text-3xl font-bold">Choose your password</h1>
      <p className="mt-1 text-muted">Your shop is ready on Xero. You&apos;ll use your email and this password to log in.</p>
      <label className="label mt-6" htmlFor="np">
        New password
      </label>
      <input id="np" className="input" type="password" autoComplete="new-password" minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} required />
      <p className="mt-1.5 text-xs text-muted">At least 8 characters.</p>
      {err && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {err}
        </p>
      )}
      <button className="btn-primary btn-lg w-full mt-6" disabled={busy || pw.length < 8}>
        {busy && <Loader2 size={18} className="animate-spin" />} Save and open my shop
      </button>
    </form>
  );
}
