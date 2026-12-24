/* Keeps Goodnight Stories working offline. Made by tools/build.py: change tools/sw-template.js, not sw.js.
   The recordings live in their own cache ("goodnight-voice"), which app.js fills, so an app update never downloads them again. */
const CACHE = "goodnight-app-286c02a077";
const FILES = ["./", "index.html", "style.css", "art.js", "app.js", "stories.json", "voice.json", "manifest.webmanifest", "fonts/Andika-400-latin.woff2", "fonts/grandstander-latin-700-normal.woff2", "icons/icon-192.png", "icons/icon-512.png"];
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting())));
// Other apps on the same site have caches too: only ever clear out this app's own old ones.
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("goodnight-app-") && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || e.request.url.includes(".apk")) return;
  e.respondWith((async () => {
    if (e.request.url.includes("/audio/")) return (await (await caches.open("goodnight-voice")).match(e.request)) || fetch(e.request);
    const app = await caches.open(CACHE);
    return (await app.match(e.request.mode === "navigate" ? "./" : e.request, { ignoreSearch: true })) || fetch(e.request);
  })());
});
