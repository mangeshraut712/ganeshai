import assert from "node:assert/strict";
import test from "node:test";
import { createFavorites } from "../radio-core.js";

const A = "AAAAAAAAAAA";
const B = "BBBBBBBBBBB";

function tabs() {
  const storage = {
    value: null,
    getItem() { return this.value; },
    setItem(key, value) {
      assert.equal(key, "ganesh_favs");
      this.value = value;
    },
  };
  const open = () => createFavorites([A, B], () => storage);
  return { first: open(), second: open(), storage, open };
}

test("sequential edits survive delayed storage events and reloads", () => {
  const { first, second, open, storage } = tabs();
  first.toggle(A);
  second.toggle(B);
  assert.deepEqual([...open().refresh()], [A, B]);
  first.toggle(A);
  assert.deepEqual([...second.refresh()], [B]);
  storage.value = null;
  assert.equal(first.refresh().size, 0);
});

test("two stale add actions for the same favorite do not cancel out", () => {
  const { first, second } = tabs();
  first.toggle(A);
  assert.deepEqual([...second.toggle(A)], [A]);
});

test("failed reads cannot overwrite another tab's selection", () => {
  const { first, second, storage } = tabs();
  first.toggle(A);
  const read = storage.getItem;
  storage.getItem = () => { throw Error("blocked"); };
  assert.deepEqual([...second.toggle(B)], [B]);
  assert.deepEqual(JSON.parse(storage.value), [A]);
  storage.getItem = read;
  assert.deepEqual([...second.refresh()], [A, B]);
});

test("unsaved changes survive read-only storage and later recovery", () => {
  const { first, storage, open } = tabs();
  const write = storage.setItem;
  storage.setItem = () => { throw Error("quota"); };
  first.toggle(A);
  assert.deepEqual([...first.refresh()], [A]);
  storage.setItem = write;
  first.toggle(B);
  assert.deepEqual([...open().refresh()], [A, B]);
});

test("recover a pending removal without dropping another tab's addition", () => {
  const { first, second, storage, open } = tabs();
  first.toggle(A);
  const write = storage.setItem;
  storage.setItem = () => { throw Error("quota"); };
  assert.equal(first.toggle(A).size, 0);
  storage.setItem = write;
  second.toggle(B);
  assert.deepEqual([...first.refresh()], [B]);
  first.toggle(B);
  assert.deepEqual([...open().refresh()], []);
});

test("repeated stale remove actions do not restore a favorite", () => {
  const { first, second, open } = tabs();
  first.toggle(A);
  second.refresh();
  first.toggle(A);
  second.toggle(A);
  assert.deepEqual([...open().refresh()], []);
});
