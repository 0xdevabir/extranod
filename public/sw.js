// Lets the app open without signal. Keeps the app's own page and code only, never photos, prices, links or answers from the server.
const CACHE = `extranod-${new URL(self.location.href).searchParams.get("v") || "1"}`;
const APP = "/app";
const OFFLINE = "/offline.html";
const SLOW_MS = 3000;

async function keepFiles(cache, urls) {
  await Promise.all(
    [...new Set(urls)].map(async (url) => {
      if (await cache.match(url)) return;
      const response = await fetch(url);
      if (!response.ok) return;
      const copy = response.clone();
      await cache.put(url, response);
      if (url.endsWith(".css")) {
        const css = await copy.text();
        const fonts = [...css.matchAll(/url\(["']?([^"')]+\.woff2)["']?\)/g)].map((m) => new URL(m[1], new URL(url, self.location.origin)).pathname);
        await keepFiles(cache, fonts);
      }
    }),
  );
}

/** Keeps the page together with every file it asks for, so it can't open half broken. */
async function keepApp(response) {
  const cache = await caches.open(CACHE);
  const html = await response.clone().text();
  await keepFiles(cache, html.match(/\/_next\/static\/[\w\-./~]+\.(?:js|css|woff2)/g) || []);
  await cache.put(APP, response);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.add(OFFLINE);
      const page = await fetch(APP, { cache: "no-store" });
      if (page.ok && !page.redirected) await keepApp(page);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith("extranod-") && name !== CACHE) await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});

async function openApp(event) {
  const network = fetch(event.request).then((response) => {
    if (response.ok && !response.redirected) event.waitUntil(keepApp(response.clone()).catch(() => {}));
    return response;
  });
  const slow = new Promise((resolve) => setTimeout(resolve, SLOW_MS));
  const first = await Promise.race([network.catch(() => undefined), slow]);
  if (first && first.status < 500) return first;
  return (await caches.match(APP)) || network.catch(() => caches.match(OFFLINE));
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(request).then(
        (kept) =>
          kept ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
            }
            return response;
          }),
      ),
    );
  } else if (request.mode === "navigate" && url.pathname === APP) {
    event.respondWith(openApp(event));
  } else if (request.mode === "navigate" && url.pathname.startsWith("/app/")) {
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE)));
  }
});
