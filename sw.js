"use strict";
// Keeps the app itself on the phone, so that it opens with no service. Map pictures are in offline.js.
// When the map is published, its version goes in here, and phones then know that there is a new one. On a developer's
// computer it stays "dev": files change there without a new version, so the server is asked first.
const VERSION = "dev";
const OURS = "railbike-mapper-"; // other sites under the same address could have files here too
const NAME = `${OURS}${VERSION}`;
const APP = ["./", "style.css", "load.js", "vendor/maplibre-gl.css", "vendor/maplibre-gl.js", "data/outlines.js",
  "el.js", "measure.js", "store.js", "model.js", "ahead.js", "offline.js", "qr.js", "line.js", "fly.js", "app.js", "settings.js", "record.js", "backup.js", "install.js", "plan.js", "ride.js", "reports.js", "practice.js", "phone.js",
  "manifest.webmanifest", "icons/icon.svg", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "icons/apple-touch-icon.png"];
const dataOf = (state) => ["lines", "places", "heights", "points"].map((name) => `data/${state}/${name}.js`);

// A state that is no longer there does not keep the app from being updated. Anything else that goes wrong does.
const take = (cache, files) => Promise.all(files.map(async (file) => {
  const ask = new Request(file, { cache: "reload" }), reply = await fetch(ask);
  if (reply.ok) return cache.put(ask, reply);
  if (reply.status !== 404) throw new Error(`${file}: ${reply.status}`);
}));
// The states that the last version had come along.
async function statesKept() {
  const found = new Set();
  for (const name of await caches.keys()) {
    if (!name.startsWith(OURS)) continue;
    for (const { url } of await (await caches.open(name)).keys()) { const state = url.match(/\/data\/([a-z]{2})\/\w+\.js$/)?.[1]; if (state) found.add(state); }
  }
  return [...found];
}

self.addEventListener("install", (e) => e.waitUntil((async () => {
  const states = await statesKept(), cache = await caches.open(NAME);
  await cache.addAll(APP.map((file) => new Request(file, { cache: "reload" })));
  await take(cache, states.flatMap(dataOf));
})()));
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith(OURS) && name !== NAME) await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener("message", (e) => {
  // A new version waits until someone says yes to it.
  if (e.data === "update") self.skipWaiting();
  // The page says which state it shows.
  const state = String(e.data?.keep ?? "");
  if (/^[a-z]{2}$/.test(state)) e.waitUntil((async () => {
    const cache = await caches.open(NAME), missing = [];
    for (const file of dataOf(state)) if (!(await cache.match(file))) missing.push(file);
    await take(cache, missing);
  })().catch(() => { /* the page asks again the next time it opens */ }));
});
self.addEventListener("fetch", (e) => {
  // What riders report is only good if it is new. reports.js keeps the last list itself, and says how old it is.
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin || /\/reports\/\w+\.json$/.test(new URL(e.request.url).pathname)) return;
  const which = e.request.mode === "navigate" ? "./" : e.request;
  const kept = async () => (await caches.open(NAME)).match(which, { ignoreSearch: true });
  e.respondWith((async () => {
    if (VERSION !== "dev") return (await kept()) ?? fetch(e.request);
    try {
      const reply = await fetch(e.request);
      if (reply.ok && (await kept())) await (await caches.open(NAME)).put(which, reply.clone());
      return reply;
    } catch { return (await kept()) ?? Response.error(); }
  })());
});
