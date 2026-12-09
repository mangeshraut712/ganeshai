import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { classifyFetch } from "../radio-core.js";

const source = readFileSync(new URL("../sw.js", import.meta.url), "utf8")
  .replace(/^import .+ from "\.\/radio-core\.js";$/m, "");

function requestResource(path, { offline = false, cached } = {}) {
  const listeners = new Map();
  const response = { ok: true, type: "basic", clone: () => response };
  let cacheWrites = 0;
  vm.runInNewContext(source, {
    CACHE_NAME: "test-shell",
    classifyFetch,
    self: {
      location: { origin: "https://radio.example" },
      addEventListener: (type, listener) => listeners.set(type, listener),
    },
    caches: {
      open: async () => ({
        match: async () => cached,
        put: async () => {
          cacheWrites += 1;
          throw new DOMException("Storage full", "QuotaExceededError");
        },
      }),
    },
    fetch: async () => {
      if (offline) throw new Error("Offline");
      return response;
    },
    Response,
  });
  let pending;
  listeners.get("fetch")({
    request: { url: `https://radio.example/${path}`, method: "GET", mode: "same-origin" },
    respondWith: (promise) => { pending = promise; },
  });
  return { pending, response, cacheWrites: () => cacheWrites };
}

test("cache quota failure keeps fresh responses for both fetch strategies", async () => {
  for (const path of ["app.js", "icon.png"]) {
    const selected = requestResource(path);
    assert.equal(await selected.pending, selected.response, path);
    assert.equal(selected.cacheWrites(), 1, path);
  }
});

test("a network failure still serves the available cached shell script", async () => {
  const cached = { fromCache: true };
  const selected = requestResource("app.js", { offline: true, cached });
  assert.equal(await selected.pending, cached);
  assert.equal(selected.cacheWrites(), 0);
});
