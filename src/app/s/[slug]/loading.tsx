/** Shown the moment a shop is tapped, while its prices load. */
export default function Loading() {
  return (
    <main className="min-h-dvh bg-paper" aria-busy="true" aria-label="Opening the shop">
      <div className="bg-ink">
        <div className="mx-auto max-w-2xl px-4 pt-4 pb-6 animate-pulse">
          <div className="h-6 w-24 rounded bg-white/10" />
          <div className="mt-4 h-8 w-56 rounded bg-white/15" />
          <div className="mt-2 h-4 w-40 rounded bg-white/10" />
          <div className="mt-3 h-6 w-48 rounded-full bg-white/10" />
        </div>
      </div>
      <div className="mx-auto max-w-2xl px-4 -mt-3">
        <div className="card p-4 animate-pulse">
          <div className="h-5 w-52 rounded bg-line" />
          <div className="mt-3 grid grid-cols-3 gap-2">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-24 rounded-xl bg-line/60" />
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
