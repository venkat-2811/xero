// Xero's only background job: catch files shared from WhatsApp and other apps.
// It doesn't store pages or anything else.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "POST" || url.origin !== self.location.origin || url.pathname !== "/share-target") return;
  event.respondWith(
    (async () => {
      try {
        const form = await event.request.formData();
        const files = form.getAll("files").filter((f) => f instanceof File && f.size > 0);
        const cache = await caches.open("xero-shared");
        for (const [i, f] of files.slice(0, 30).entries()) {
          await cache.put(
            `/__shared/${Date.now()}-${String(i).padStart(2, "0")}`,
            new Response(f, {
              headers: {
                "content-type": f.type || "application/octet-stream",
                "x-name": encodeURIComponent(f.name || "file"),
                "x-at": String(Date.now()),
              },
            })
          );
        }
        return Response.redirect(files.length ? "/share" : "/share?empty=1", 303);
      } catch {
        return Response.redirect("/share?empty=1", 303);
      }
    })()
  );
});
