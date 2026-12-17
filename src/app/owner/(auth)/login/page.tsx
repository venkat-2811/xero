"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/browser";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setErr("");
        const { error } = await supabaseBrowser().auth.signInWithPassword({ email: email.trim(), password });
        if (error) {
          setErr(error.message.includes("confirm") ? "Please confirm your email first (check your inbox)." : "Wrong email or password.");
          setBusy(false);
          return;
        }
        router.replace("/owner");
        router.refresh();
      }}
    >
      <h1 className="text-3xl font-bold">Welcome back</h1>
      <p className="mt-1 text-muted">Log in to see your print queue.</p>
      <div className="mt-6 space-y-3">
        <div>
          <label className="label" htmlFor="e">Email</label>
          <input id="e" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <div>
          <label className="label" htmlFor="p">Password</label>
          <input id="p" className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </div>
      </div>
      {err && <p className="mt-3 text-sm text-danger">{err}</p>}
      <button className="btn-primary btn-lg w-full mt-6" disabled={busy}>
        {busy && <Loader2 size={18} className="animate-spin" />} Log in
      </button>
      <p className="mt-5 text-sm text-muted text-center">
        New shop?{" "}
        <Link href="/owner/signup" className="font-semibold text-brand">
          Join free
        </Link>
      </p>
    </form>
  );
}
