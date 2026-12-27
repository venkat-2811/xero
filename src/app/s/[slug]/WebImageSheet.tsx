"use client";

import { useState } from "react";
import { Check, ClipboardPaste, Link2, Loader2, Search } from "lucide-react";
import { Sheet } from "@/components/Sheet";
import { FriendlyError } from "@/lib/pdf-errors";

type Result = { id: string; title: string; thumb: string; url: string; creator?: string; license?: string };

async function fetchImage(url: string) {
  const res = await fetch(`/api/image-proxy?url=${encodeURIComponent(url)}`);
  if (!res.ok) throw new FriendlyError("Couldn't get that image. Try another one, or copy & paste it.");
  return res.blob();
}

export function WebImageSheet({
  open,
  onClose,
  onAddImages,
}: {
  open: boolean;
  onClose: () => void;
  onAddImages: (blobs: Blob[], name: string) => Promise<void>;
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Result[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const [added, setAdded] = useState<Set<string>>(new Set());
  const [link, setLink] = useState("");
  const [msg, setMsg] = useState("");

  const search = async () => {
    if (!q.trim()) return;
    setSearching(true);
    setMsg("");
    try {
      const res = await fetch(`/api/image-search?q=${encodeURIComponent(q.trim())}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setResults(json.results);
    } catch (e) {
      setMsg((e as Error).message || "Search failed.");
    } finally {
      setSearching(false);
    }
  };

  const add = async (key: string, getBlob: () => Promise<Blob>, name: string) => {
    setAdding(key);
    setMsg("");
    try {
      await onAddImages([await getBlob()], name);
      setAdded((s) => new Set(s).add(key));
    } catch (e) {
      setMsg(e instanceof FriendlyError ? e.message : "Couldn't add that image.");
    } finally {
      setAdding(null);
    }
  };

  const pasteImage = async () => {
    setMsg("");
    try {
      for (const it of await navigator.clipboard.read()) {
        const t = it.types.find((x) => x.startsWith("image/"));
        if (t) {
          const blob = await it.getType(t);
          await add("paste-" + Date.now(), async () => blob, "Copied image");
          return;
        }
        if (it.types.includes("text/plain")) {
          const txt = await (await it.getType("text/plain")).text();
          if (/^https?:\/\//.test(txt.trim())) {
            setLink(txt.trim());
            return;
          }
        }
      }
      setMsg("No copied image found. In Chrome, long-press the image → Copy image.");
    } catch {
      setMsg("Allow clipboard access when asked, or paste the image link below.");
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title="Add from the web">
      <div className="rounded-xl bg-mint-2 border border-brand/20 p-3 text-sm text-ink-2">
        <b className="text-ink">Found it on Google?</b> Long-press the image → <b>Copy image</b> → come back and tap{" "}
        <b>Paste copied image</b>.
        <button onClick={pasteImage} className="btn-dark w-full mt-3 h-10">
          <ClipboardPaste size={16} /> Paste copied image
        </button>
      </div>

      <form
        className="mt-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          search();
        }}
      >
        <label className="relative flex-1">
          <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
          <input
            className="input pl-10 h-11"
            placeholder="Search free images (e.g. India map)"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            inputMode="search"
          />
        </label>
        <button className="btn-primary h-11" disabled={searching || !q.trim()}>
          {searching ? <Loader2 size={16} className="animate-spin" /> : "Search"}
        </button>
      </form>

      {msg && <p className="mt-3 text-sm text-danger">{msg}</p>}

      {results && (
        <div className="mt-3">
          {results.length === 0 ? (
            <p className="text-sm text-muted">No images found. Try other words.</p>
          ) : (
            <>
              <p className="text-xs text-muted mb-2">Tap an image to add it. Free-to-use images from Openverse.</p>
              <div className="grid grid-cols-3 gap-2">
                {results.map((r) => {
                  const key = "r-" + r.id;
                  const done = added.has(key);
                  return (
                    <button
                      key={r.id}
                      className="relative aspect-square rounded-lg overflow-hidden bg-paper border border-line"
                      onClick={() => add(key, () => fetchImage(r.url).catch(() => fetchImage(r.thumb)), r.title || q)}
                      disabled={!!adding}
                      title={r.title}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={r.thumb} alt={r.title} loading="lazy" decoding="async" className="size-full object-cover" />
                      {(adding === key || done) && (
                        <span className="absolute inset-0 grid place-items-center bg-ink/50 text-white">
                          {done ? <Check size={26} /> : <Loader2 size={22} className="animate-spin" />}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      <form
        className="mt-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (link.trim()) add("l-" + link, () => fetchImage(link.trim()), "Image from link");
        }}
      >
        <label className="label">Or paste an image link</label>
        <div className="flex gap-2">
          <label className="relative flex-1">
            <Link2 size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
            <input
              className="input pl-10 h-11"
              placeholder="https://…"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              inputMode="url"
            />
          </label>
          <button className="btn-ghost h-11" disabled={!link.trim() || !!adding}>
            Add
          </button>
        </div>
      </form>
      {added.size > 0 && (
        <button onClick={onClose} className="btn-primary w-full btn-lg mt-5">
          Done · {added.size} added
        </button>
      )}
    </Sheet>
  );
}
