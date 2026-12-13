import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { classifyFetch } from "../radio-core.js";

const source = readFileSync(new URL("../sw.js", import.meta.url), "utf8")
  .replace(/^import .+ from "\.\/radio-core\.js";$/m, "");

function requestResource(path, { offline = false, cached, errorName = "QuotaExceededError" } = {}) {
  const listeners = new Map();
  const copy = { ok: true, type: "basic" };
  const response = { ...copy, clone: () => copy };
  const warnings = [];
  let stored;
  let cacheWrites = 0;
  vm.runInNewContext(source, {
    CACHE_NAME: "test-shell",
    classifyFetch,
    console: { warn: (...args) => warnings.push(args) },
    self: {
      location: { origin: "https://radio.example" },
      addEventListener: (type, listener) => listeners.set(type, listener),
    },
    caches: {
      open: async () => ({
        match: async () => cached,
        put: async (request, value) => {
          stored = value;
          cacheWrites += 1;
          throw new DOMException("failure details", errorName);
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
  return { pending, response, copy, warnings, stored: () => stored, cacheWrites: () => cacheWrites };
}

test("cache quota failure keeps fresh responses for both fetch strategies", async () => {
  for (const path of ["app.js", "icon.png"]) {
    const selected = requestResource(path);
    assert.equal(await selected.pending, selected.response, path);
    assert.equal(selected.cacheWrites(), 1, path);
    assert.equal(selected.stored(), selected.copy);
    assert.deepEqual(selected.warnings, []);
  }
});

test("a network failure still serves the available cached shell script", async () => {
  const cached = { fromCache: true };
  const selected = requestResource("app.js", { offline: true, cached });
  assert.equal(await selected.pending, cached);
  assert.equal(selected.cacheWrites(), 0);
});

test("unexpected cache errors are reported without exposing the request or losing the response", async () => {
  for (const path of ["app.js", "icon.png"]) {
    const selected = requestResource(path, { errorName: "InvalidStateError" });
    assert.equal(await selected.pending, selected.response);
    assert.deepEqual(selected.warnings, [["Service worker cache write failed", "InvalidStateError"]]);
  }
});
