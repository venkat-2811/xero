"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { LogoMark } from "@/components/Logo";
import { supabaseBrowser } from "@/lib/supabase/browser";

// Same second step as the JobKaro admin: a 6-digit code from an authenticator app.
export function VerifyAdmin() {
  const router = useRouter();
  const [mode, setMode] = useState<"loading" | "enroll" | "challenge">("loading");
  const [factorId, setFactorId] = useState("");
  const [qr, setQr] = useState<string | null>(null);
  const [secret, setSecret] = useState("");
  const [code, setCode] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const sb = supabaseBrowser();
      const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aal?.currentLevel === "aal2") return router.replace("/admin");
      const { data: f } = await sb.auth.mfa.listFactors();
      const totp = f?.totp?.find((x: { status: string }) => x.status === "verified");
      if (totp) {
        setFactorId(totp.id);
        setMode("challenge");
        return;
      }
      for (const u of f?.all?.filter((x: { status: string }) => x.status === "unverified") ?? []) await sb.auth.mfa.unenroll({ factorId: u.id });
      const { data, error } = await sb.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: `Xero admin ${new Date().toISOString().slice(0, 10)}`,
      });
      if (error) return setErr(error.message);
      setFactorId(data.id);
      setQr(data.totp.qr_code);
      setSecret(data.totp.secret);
      setMode("enroll");
    })();
  }, [router]);

  async function verify(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    const { error } = await supabaseBrowser().auth.mfa.challengeAndVerify({ factorId, code: code.trim() });
    setBusy(false);
    if (error) return setErr("That code didn't match. Use the newest code from your authenticator app.");
    router.replace("/admin");
    router.refresh();
  }

  return (
    <main className="min-h-dvh bg-paper grid place-items-center px-4">
      <form onSubmit={verify} className="card w-full max-w-md p-6 space-y-4">
        <div className="flex items-center gap-3">
          <LogoMark size={30} />
          <h1 className="text-2xl font-bold">{mode === "enroll" ? "Secure the admin panel" : "Admin verification"}</h1>
        </div>
        {mode === "loading" && <div className="h-48 rounded-xl bg-paper animate-pulse" />}
        {mode === "enroll" && (
          <>
            <p className="text-sm text-ink-2">
              Admin access needs a second step. Scan this with Google Authenticator, Microsoft Authenticator or 1Password, then
              enter the 6-digit code.
            </p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {qr && <img src={qr} alt="Authenticator QR code" className="mx-auto size-48 rounded-lg bg-white p-2 border border-line" />}
            {secret && (
              <p className="text-center text-xs text-muted">
                Or enter this key manually: <span className="font-mono text-ink break-all">{secret}</span>
              </p>
            )}
          </>
        )}
        {mode === "challenge" && <p className="text-sm text-ink-2">Enter the 6-digit code from your authenticator app.</p>}
        {mode !== "loading" && (
          <>
            <input
              aria-label="6-digit code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              autoFocus
              className="input text-center font-mono text-lg tracking-[0.4em]"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            />
            <button className="btn-primary w-full" disabled={code.length !== 6 || busy}>
              {mode === "enroll" ? "Verify and continue" : "Unlock admin"}
            </button>
          </>
        )}
        {err && (
          <p role="alert" className="text-sm text-danger">
            {err}
          </p>
        )}
      </form>
    </main>
  );
}
