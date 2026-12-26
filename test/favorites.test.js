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

for (const failure of ["getItem", "setItem"]) {
  test(`a later remote removal survives recovery from failed ${failure}`, () => {
    const { first, second, storage, open } = tabs();
    const original = storage[failure];
    storage[failure] = () => { throw Error("unavailable"); };
    first.toggle(A);
    storage[failure] = original;
    second.toggle(A);
    assert.deepEqual([...first.refresh()], [A]);
    second.toggle(A);
    assert.deepEqual([...first.refresh()], []);
    first.toggle(B);
    assert.deepEqual([...open().refresh()], [B]);
  });
}

test("a removal acknowledged elsewhere cannot erase a later re-add", () => {
  const { first, second, storage, open } = tabs();
  first.toggle(A);
  second.refresh();
  const write = storage.setItem;
  storage.setItem = () => { throw Error("unavailable"); };
  first.toggle(A);
  storage.setItem = write;
  second.toggle(A);
  assert.deepEqual([...first.refresh()], []);
  second.toggle(A);
  first.toggle(B);
  assert.deepEqual([...open().refresh()], [A, B]);
});

test("an unobserved intermediate save cannot establish which edit came last", () => {
  const { first, second, storage, open } = tabs();
  const write = storage.setItem;
  storage.setItem = () => { throw Error("unavailable"); };
  first.toggle(A);
  storage.setItem = write;
  second.toggle(A);
  const acknowledgement = storage.value;
  second.toggle(A);
  // Both orderings deliver the same snapshots. Keep the local change until a
  // current read confirms it, even if a matching intermediate save was missed.
  assert.deepEqual([...first.refresh(acknowledgement)], [A]);
  first.toggle(B);
  assert.deepEqual([...open().refresh()], [A, B]);
});

test("an older notification about another favorite cannot acknowledge a pending removal", () => {
  const { first, storage } = tabs();
  first.toggle(A);
  const write = storage.setItem;
  storage.setItem = () => { throw Error("unavailable"); };
  first.toggle(A);
  storage.setItem = write;
  // Queued before A was selected, this notification only added B.
  assert.deepEqual([...first.refresh(JSON.stringify([B]), "[]")], []);
});

test("an old add event cannot erase a newer unsaved addition of the same favorite", () => {
  const { first, second, storage, open } = tabs();
  second.toggle(A);
  const oldAddition = storage.value;
  second.toggle(A);
  const write = storage.setItem;
  storage.setItem = () => { throw Error("quota"); };
  first.toggle(A);
  storage.setItem = write;
  assert.deepEqual([...first.refresh(oldAddition, null)], [A]);
  assert.deepEqual([...first.refresh("[]", oldAddition)], [A]);
  first.toggle(B);
  assert.deepEqual([...open().refresh()], [A, B]);
});
