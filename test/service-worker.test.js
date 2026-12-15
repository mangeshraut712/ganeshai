import assert from "node:assert/strict";
import test from "node:test";
import { CACHE_NAME } from "../radio-core.js";

test("activation removes only obsolete GaneshAI versioned caches", async () => {
  const prior = ["ganesh-ai-v1", "ganesh-ai-v2"];
  const other = ["portfolio-shell-v2", "dotfit-catalog-v1", "ganesh-ai-vendor-assets"];
  const keys = new Set([...prior, CACHE_NAME, ...other]);
  const listeners = new Map();
  let claimed = false;
  globalThis.self = {
    addEventListener: (type, handler) => listeners.set(type, handler),
    clients: { claim: async () => { claimed = true; } },
  };
  globalThis.caches = {
    keys: async () => [...keys],
    delete: async (key) => keys.delete(key),
  };
  try {
    await import("../sw.js");
    let activation;
    listeners.get("activate")({
      waitUntil: (promise) => { activation = promise; },
    });
    await activation;
    assert.equal(claimed, true);
    assert.deepEqual([...keys], [CACHE_NAME, ...other]);
  } finally {
    delete globalThis.self;
    delete globalThis.caches;
  }
});
