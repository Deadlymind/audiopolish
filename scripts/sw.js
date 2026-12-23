// Keeps this app on the device, so it opens without a connection.
// scripts/offline.mjs fills in the three constants after each build.
const release = "@@RELEASE@@";
const entry = "@@ENTRY@@";
/** Needed to open any page. Fetched when the worker is installed. */
const shell = [/*@@SHELL@@*/];
/** The rest of the app. Fetched when the page asks for it, one file at a time. */
const whole = [/*@@WHOLE@@*/];

/** Both designs of the app live at one address. This asks for a file of the new one, and no cookie has a say in it. */
const ask = (path, how) => fetch(`${path}?look=new`, { credentials: "omit", ...how });

const cacheName = `loadout-${release}`;
const sharedName = "loadout-shared";

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      // All of them or none: a page without its code is worse than no page.
      const answers = await Promise.all(shell.map((path) => ask(path, { cache: "no-cache" })));
      const missing = shell.filter((_, index) => !answers[index].ok || answers[index].redirected);
      if (missing.length) throw new Error(`Not there: ${missing.join(", ")}`);
      await Promise.all(shell.map((path, index) => cache.put(path, answers[index])));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith("loadout-") && name !== cacheName && name !== sharedName) await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.loadout !== "keep") return;
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      for (const path of whole) {
        if (await cache.match(path)) continue;
        try {
          const response = await ask(path, { priority: "low" });
          if (response.ok) await cache.put(path, response);
        } catch {
          // The connection went away. The next visit carries on from here.
          return;
        }
      }
      event.source?.postMessage({ loadout: "kept" });
    })(),
  );
});

/** Pages are kept by address alone: /faq/?lang=fr is the same page as /faq/. */
const pageKey = (url) => new URL(url.pathname, url.origin).href;

async function openPage(request, url) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok && response.type === "basic" && !response.redirected) await cache.put(pageKey(url), response.clone());
    return response;
  } catch (error) {
    const key = pageKey(url);
    const kept = (await cache.match(key)) ?? (await cache.match(key.endsWith("/") ? key.slice(0, -1) : `${key}/`)) ?? (await cache.match("/"));
    if (kept) return kept;
    throw error;
  }
}

/** Files under /_next/static/ are named after their content, so a kept copy is always right. */
async function openHashed(request) {
  const kept = await caches.match(request);
  const response = kept ?? (await fetch(request));
  if (!kept && response.ok) (await caches.open(cacheName)).put(request, response.clone());
  // The bundler writes what a worker has to load behind the "#" of its address. The worker takes
  // its address from the answer, and a kept answer has lost that part. A new answer has no
  // address of its own, so the one that was asked for counts.
  return request.destination === "worker" || request.destination === "sharedworker" ? new Response(response.body, response) : response;
}

/** Everything else may change between releases: ask first, fall back to the kept copy. */
async function openOther(request, url) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok && response.type === "basic") cache.put(url.pathname, response.clone());
    return response;
  } catch (error) {
    const kept = await cache.match(url.pathname);
    if (kept) return kept;
    throw error;
  }
}

/** Files from the share menu of a phone wait in a cache until the app picks them up. */
async function takeShared(request) {
  const files = (await request.formData()).getAll("files").filter((part) => part instanceof File);
  const cache = await caches.open(sharedName);
  for (const [index, file] of files.entries()) {
    await cache.put(`/shared/${Date.now()}-${index}`, new Response(file, { headers: { "content-type": file.type || "application/octet-stream", "x-name": encodeURIComponent(file.name) } }));
  }
  return Response.redirect(`${entry}?shared=1`, 303);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.method === "POST" && url.pathname === "/share/") event.respondWith(takeShared(request));
  if (request.method !== "GET" || request.headers.has("range")) return;
  if (request.mode === "navigate") event.respondWith(openPage(request, url));
  else if (url.pathname.startsWith("/_next/static/")) event.respondWith(openHashed(request));
  else event.respondWith(openOther(request, url));
});
