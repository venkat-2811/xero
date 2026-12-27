"use client";

import { useState } from "react";
import { Loader2, LockKeyhole } from "lucide-react";
import { Sheet } from "@/components/Sheet";
import { FriendlyError } from "@/lib/pdf-errors";

/** Opens a password-protected PDF on the customer's own phone. */
export function PasswordSheet({
  file,
  onClose,
  onUnlocked,
}: {
  file: File;
  onClose: () => void;
  onUnlocked: (r: { bytes: Uint8Array; pages: number }) => void;
}) {
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <Sheet open onClose={() => !busy && onClose()} title="This PDF has a password">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr("");
          try {
            const { unlockPdf } = await import("@/lib/pdf-view");
            const r = await unlockPdf(new Uint8Array(await file.arrayBuffer()), pw);
            if (r) return onUnlocked(r);
            setErr("That password didn't open it. Check capital letters and try again.");
          } catch (x) {
            setErr(x instanceof FriendlyError ? x.message : "This PDF couldn't be opened. Try saving it again without a password.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <p className="flex items-center gap-2 font-medium">
          <LockKeyhole size={17} className="text-muted shrink-0" /> <span className="truncate">{file.name}</span>
        </p>
        <label className="label mt-4" htmlFor="pdfpw">
          Password
        </label>
        <input
          id="pdfpw"
          className="input"
          type="text"
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          autoFocus
          value={pw}
          onChange={(e) => setPw(e.target.value)}
        />
        <p className="mt-2 text-sm text-muted">
          e-Aadhaar: first 4 letters of your name in CAPITALS + your birth year. Example: Ramesh Kumar, 1990 → RAME1990
        </p>
        {err && (
          <p role="alert" className="mt-3 text-sm text-danger">
            {err}
          </p>
        )}
        <button className="btn-primary btn-lg w-full mt-4" disabled={!pw || busy}>
          {busy && <Loader2 size={18} className="animate-spin" />} {busy ? "Opening…" : "Open and add"}
        </button>
        <p className="mt-3 text-xs text-muted text-center">The password stays on your phone. Xero and the shop never see it.</p>
      </form>
    </Sheet>
  );
}
