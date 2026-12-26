/**
 * GaneshAI service worker.
 * Same-origin shell only. YouTube, thumbnails, and other third parties are never intercepted.
 * HTML, CSS, and JS stay network-first so a published update is not stuck behind the cache.
 */

import { CACHE_NAME, SHELL_ASSETS, classifyFetch, isObsoleteShellCache } from "./radio-core.js";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter(isObsoleteShellCache).map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

// An active worker can lose access to storage after installation.
async function openShellCache() {
  try {
    return await caches.open(CACHE_NAME);
  } catch {
    return null;
  }
}

async function matchShell(cache, request) {
  try {
    return await cache?.match(request);
  } catch {
    // A failed lookup should not prevent trying another fallback key.
    return null;
  }
}

async function storeResponse(cache, request, response) {
  if (!cache || !response?.ok || response.type !== "basic") return;
  try {
    await cache.put(request, response.clone());
  } catch (error) {
    // Storage pressure is expected. Keep the fresh response for all write failures.
    if (error?.name !== "QuotaExceededError") {
      console.warn("Service worker cache write failed", error?.name || "UnknownError");
    }
  }
}

async function cacheFirst(request) {
  const cache = await openShellCache();
  const cached = await matchShell(cache, request);
  if (cached) return cached;
  const response = await fetch(request);
  await storeResponse(cache, request, response);
  return response;
}

async function networkFirst(request) {
  const cache = await openShellCache();
  try {
    const response = await fetch(request);
    await storeResponse(cache, request, response);
    return response;
  } catch {
    const cached = await matchShell(cache, request)
      || (request.mode === "navigate"
        ? await matchShell(cache, "./index.html") || await matchShell(cache, "./")
        : null);
    if (cached) return cached;
    return new Response("Offline", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}

self.addEventListener("fetch", (event) => {
  const decision = classifyFetch({
    requestUrl: event.request.url,
    method: event.request.method,
    pageOrigin: self.location.origin,
  });
  if (decision === "bypass") return;
  event.respondWith(decision === "cache-first" ? cacheFirst(event.request) : networkFirst(event.request));
});
