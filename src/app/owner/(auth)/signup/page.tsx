"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2, MailCheck } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/browser";

export default function SignupPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [sent, setSent] = useState(false);

  if (sent) {
    return (
      <div className="text-center">
        <MailCheck size={44} className="mx-auto text-brand" />
        <h1 className="mt-4 text-2xl font-bold">Check your email</h1>
        <p className="mt-2 text-muted">
          We sent a confirmation link to <b className="text-ink">{email}</b>. Open it to finish setting up your shop.
        </p>
      </div>
    );
  }

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (password.length < 8) return setErr("Use at least 8 characters for the password.");
        setBusy(true);
        setErr("");
        const { data, error } = await supabaseBrowser().auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: `${location.origin}/owner/auth/callback` },
        });
        setBusy(false);
        if (error) return setErr(error.message);
        if (data.session) {
          router.replace("/owner/onboarding");
          router.refresh();
        } else setSent(true);
      }}
    >
      <h1 className="text-3xl font-bold">Put your shop on Xero</h1>
      <p className="mt-1 text-muted">Free forever for walk-in orders. Takes 3 minutes.</p>
      <div className="mt-6 space-y-3">
        <div>
          <label className="label" htmlFor="e">Email</label>
          <input id="e" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <div>
          <label className="label" htmlFor="p">Create a password</label>
          <input id="p" className="input" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} />
        </div>
      </div>
      {err && <p className="mt-3 text-sm text-danger">{err}</p>}
      <button className="btn-primary btn-lg w-full mt-6" disabled={busy}>
        {busy && <Loader2 size={18} className="animate-spin" />} Create account
      </button>
      <p className="mt-5 text-sm text-muted text-center">
        Already joined?{" "}
        <Link href="/owner/login" className="font-semibold text-brand">
          Log in
        </Link>
      </p>
    </form>
  );
}
