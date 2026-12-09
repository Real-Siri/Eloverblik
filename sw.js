// Service worker: gør appen brugbar uden internet.
// Henter altid nyt først; uden net bruges den senest gemte udgave. Rører kun appens egne filer – ingen andre adresser.
const CACHE = "elraad-2.0.3";
const SHELL = [
  "./", "index.html", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png",
  "css/app.css", "js/main.js", "js/lager.js", "js/tariffer.js", "js/priser.js", "js/filer.js", "js/beregn.js", "js/ui.js",
  "js/visning/nu.js", "js/visning/planlaeg.js", "js/visning/analyse.js", "js/visning/opsaetning.js",
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("elraad-") && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return; // andre adresser: ikke vores sag
  const isPrices = /priser-DK[12](-aar)?\.json$/.test(url.pathname);
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const key = isPrices ? url.pathname : e.request; // prisfiler gemmes uden ?t=… så den seneste altid findes
    try {
      const res = await fetch(e.request);
      if (res.ok) cache.put(key, res.clone());
      return res;
    } catch (err) {
      const hit = await cache.match(key, { ignoreSearch: true });
      if (!hit) throw err;
      if (!isPrices) return hit;
      // Markér, at prisfilen kommer fra lageret, så appen kan sige det.
      const h = new Headers(hit.headers); h.set("x-elraad-offline", "1");
      return new Response(await hit.blob(), { status: 200, headers: h });
    }
  })());
});
