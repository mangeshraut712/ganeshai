import assert from "node:assert/strict";
import { mock, test } from "node:test";

const cases = [
  [undefined, /did not load/i],
  [[], /no usable songs/i],
  [[{ title: "Missing track ID" }], /no usable songs/i],
  [[{ title: "Demo", artist: "Demo", id: "AAAAAAAAAAA" }], null],
];

for (const [index, [catalog, error]] of cases.entries()) {
  test(`playlist startup for ${JSON.stringify(catalog)}`, async (t) => {
    const reload = mock.fn();
    const player = { replaceChildren: mock.fn() };
    const makeElement = (tag) => ({
      tag,
      setAttribute(name, value) { this[name] = value; },
      addEventListener(name, listener) { this[name] = listener; },
    });
    let now = 0;
    globalThis.window = {
      GANESH_SONGS: catalog,
      location: { reload },
      performance: { now: () => now },
    };
    globalThis.document = {
      readyState: "loading",
      addEventListener: mock.fn(),
      createElement: makeElement,
      getElementById: (id) => id === "player-card" ? player : null,
    };
    t.after(() => {
      delete globalThis.window;
      delete globalThis.document;
    });
    await import(`../app.js?case=${index}`);
    if (!error) {
      assert.equal(player.replaceChildren.mock.callCount(), 0);
      assert.equal(reload.mock.callCount(), 0);
      assert.equal(document.addEventListener.mock.calls[0].arguments[0], "DOMContentLoaded");
      return;
    }
    assert.equal(document.addEventListener.mock.callCount(), 0);
    const [notice, retry] = player.replaceChildren.mock.calls[0].arguments;
    assert.equal(notice.tag, "div");
    assert.match(notice.textContent, error);
    assert.doesNotMatch(notice.textContent, /connection/i);
    assert.equal(notice.role, "alert");
    assert.match(notice.textContent, /playlist unavailable/i);
    assert.equal(retry.tag, "button");
    assert.match(retry.textContent, /retry/i);
    assert.equal(reload.mock.callCount(), 0);
    retry.click();
    retry.click();
    assert.equal(reload.mock.callCount(), 1);
    // An interrupted navigation leaves the same document in place.
    now += 750;
    assert.ok(!retry.disabled);
    retry.click();
    assert.equal(reload.mock.callCount(), 2);
  });
}
