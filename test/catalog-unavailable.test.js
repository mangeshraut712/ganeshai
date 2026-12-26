import assert from "node:assert/strict";
import { mock, test } from "node:test";

for (const catalog of [undefined, [], [{ title: "Missing track ID" }]]) {
  test(`unavailable playlist offers a reload for ${JSON.stringify(catalog)}`, async (t) => {
    const reload = mock.fn();
    const player = { replaceChildren: mock.fn() };
    const makeElement = (tag) => ({
      tag,
      setAttribute(name, value) { this[name] = value; },
      addEventListener(name, listener) { this[name] = listener; },
    });
    globalThis.window = { GANESH_SONGS: catalog, location: { reload } };
    globalThis.document = {
      createElement: makeElement,
      getElementById: (id) => id === "player-card" ? player : null,
    };
    t.after(() => {
      delete globalThis.window;
      delete globalThis.document;
    });
    await import(`../app.js?catalog=${catalog?.length}`);
    const [notice, retry] = player.replaceChildren.mock.calls[0].arguments;
    assert.equal(notice.role, "alert");
    assert.match(notice.textContent, /playlist unavailable/i);
    assert.equal(retry.tag, "button");
    assert.match(retry.textContent, /retry/i);
    assert.equal(reload.mock.callCount(), 0);
    retry.click();
    assert.equal(reload.mock.callCount(), 1);
  });
}
