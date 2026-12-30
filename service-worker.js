const CACHE_NAME = "invisible-internet-v2";
const APP_SHELL = [
  "/",
  "/index.html",
  "/styles.css",
  "/manifest.webmanifest",
  "/src/app.js",
  "/src/protocol.js",
  "/src/simulation.js",
  "/src/receiver.js",
  "/assets/favicon.svg",
  "/assets/bitstream.svg",
  "/assets/architecture.svg",
  "/assets/camera-detection.svg",
  "/assets/wiring.svg",
  "/docs/hardware.md",
  "/firmware/esp32_vlc_sender/esp32_vlc_sender.ino",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(caches.match(request).then((cached) => {
    if (cached) return cached;
    return fetch(request).then((response) => {
      if (!response.ok) return response;
      const copy = response.clone();
      caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
      return response;
    }).catch(() => {
      if (request.mode === "navigate") return caches.match("/index.html");
      throw new Error(`Offline resource unavailable: ${new URL(request.url).pathname}`);
    });
  }));
});
