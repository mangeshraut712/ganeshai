import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { classifyFetch } from "../radio-core.js";

const source = readFileSync(new URL("../sw.js", import.meta.url), "utf8")
  .replace(/^import .+ from "\.\/radio-core\.js";$/m, "");

function worker({ network, entries = {}, failOpen = false, failMatch = () => false } = {}) {
  const listeners = new Map();
  const store = new Map(Object.entries(entries));
  const fetched = [];
  const events = { skipWaiting: 0, added: null };
  vm.runInNewContext(source, {
    CACHE_NAME: "test-shell",
    SHELL_ASSETS: ["./index.html", "./app.js"],
    classifyFetch,
    isObsoleteShellCache: () => false,
    console: { warn: () => {} },
    self: {
      location: { origin: "https://radio.example" },
      addEventListener: (type, listener) => listeners.set(type, listener),
      skipWaiting: async () => { events.skipWaiting += 1; },
    },
    caches: {
      open: async () => failOpen ? Promise.reject(new Error("storage unavailable")) : ({
        match: async (request) => {
          const key = typeof request === "string" ? request : request.url;
          if (failMatch(key)) throw new Error("lookup failed");
          return store.get(key);
        },
        put: async (request, value) => { store.set(request.url, value); },
        addAll: async (assets) => { events.added = assets; },
      }),
    },
    fetch: async (request) => {
      fetched.push(request.url);
      if (network instanceof Error) throw network;
      return network;
    },
    Response,
  });

  function dispatch(url, { method = "GET", mode = "same-origin" } = {}) {
    let pending = null;
    listeners.get("fetch")({
      request: { url, method, mode },
      respondWith: (promise) => { pending = promise; },
    });
    return pending;
  }

  async function install() {
    let done;
    listeners.get("install")({ waitUntil: (promise) => { done = promise; } });
    await done;
  }

  return { dispatch, install, store, fetched, events };
}

const fresh = (body = "fresh") => {
  const copy = { ok: true, type: "basic", body };
  return { ...copy, clone: () => copy };
};

test("install precaches the shell and activates immediately", async () => {
  const sw = worker();
  await sw.install();
  assert.deepEqual(sw.events.added, ["./index.html", "./app.js"]);
  assert.equal(sw.events.skipWaiting, 1);
});

test("cross-origin, non-GET and non-http requests are not intercepted", () => {
  const sw = worker({ network: fresh() });
  assert.equal(sw.dispatch("https://i.ytimg.com/vi/x/hq.jpg"), null);
  assert.equal(sw.dispatch("https://radio.example/app.js", { method: "POST" }), null);
  assert.equal(sw.dispatch("chrome-extension://abc/app.js"), null);
  assert.deepEqual(sw.fetched, []);
});

test("images are served from cache without a network request", async () => {
  const cached = { cached: true };
  const sw = worker({ network: fresh(), entries: { "https://radio.example/ganesh-logo.webp": cached } });
  assert.equal(await sw.dispatch("https://radio.example/ganesh-logo.webp"), cached);
  assert.deepEqual(sw.fetched, []);
});

test("an uncached image is fetched and stored", async () => {
  const response = fresh("img");
  const sw = worker({ network: response });
  assert.equal(await sw.dispatch("https://radio.example/icon-192.png"), response);
  assert.equal(sw.store.get("https://radio.example/icon-192.png").body, "img");
});

test("scripts go to the network first even when cached, and refresh the cache", async () => {
  const response = fresh("new");
  const sw = worker({ network: response, entries: { "https://radio.example/app.js": { body: "old" } } });
  assert.equal(await sw.dispatch("https://radio.example/app.js"), response);
  assert.equal(sw.store.get("https://radio.example/app.js").body, "new");
});

test("error and opaque responses are returned but never cached", async () => {
  for (const response of [{ ok: false, type: "basic", status: 500 }, { ok: true, type: "opaque" }]) {
    const network = { ...response, clone: () => ({ ...response }) };
    const sw = worker({ network });
    assert.equal(await sw.dispatch("https://radio.example/app.js"), network);
    assert.equal(sw.store.size, 0);
  }
});

test("offline requests fall back to the cached copy", async () => {
  const cached = { body: "cached app" };
  const sw = worker({ network: new Error("offline"), entries: { "https://radio.example/app.js": cached } });
  assert.equal(await sw.dispatch("https://radio.example/app.js"), cached);
});

test("offline navigations fall back to the cached index page", async () => {
  const index = { body: "shell" };
  const sw = worker({ network: new Error("offline"), entries: { "./index.html": index } });
  assert.equal(await sw.dispatch("https://radio.example/?song=3", { mode: "navigate" }), index);
});

test("offline requests with nothing cached get a plain-text 503", async () => {
  const sw = worker({ network: new Error("offline"), entries: { "./index.html": { body: "shell" } } });
  const response = await sw.dispatch("https://radio.example/styles.css");
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("Content-Type"), "text/plain; charset=utf-8");
  assert.equal(await response.text(), "Offline");
});

for (const [fault, options] of [
  ["open", { failOpen: true }],
  ["match", { failMatch: () => true }],
]) {
  test(`failed cache ${fault} still allows online requests`, async () => {
    const network = fresh();
    const sw = worker({ network, ...options });
    const urls = ["https://radio.example/ganesh-logo.webp", "https://radio.example/app.js"];
    for (const url of urls) assert.equal(await sw.dispatch(url), network);
    assert.deepEqual(sw.fetched, urls);
  });

  test(`failed cache ${fault} returns the offline response for an unavailable page`, async () => {
    const sw = worker({ network: new Error("offline"), ...options });
    const response = await sw.dispatch("https://radio.example/?song=3", { mode: "navigate" });
    assert.equal(response.status, 503);
    assert.equal(await response.text(), "Offline");
  });
}

test("a failed navigation lookup still allows the cached index fallback", async () => {
  const index = { body: "shell" };
  const url = "https://radio.example/?song=3";
  const sw = worker({
    network: new Error("offline"),
    entries: { "./index.html": index },
    failMatch: (key) => key === url,
  });
  assert.equal(await sw.dispatch(url, { mode: "navigate" }), index);
});
