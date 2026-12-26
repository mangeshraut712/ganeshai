import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import {
  arrangeQueue,
  artworkUrl,
  classifyFetch,
  cycleRepeatMode,
  endedAction,
  filterQueue,
  formatTime,
  loadYouTubeAPI,
  moveTab,
  msUntilNextMinute,
  parseFavorites,
  parseMuted,
  parseRepeatMode,
  parseVolume,
  playbackErrorDecision,
  playerReadyPlan,
  previousAction,
  sanitizeCatalog,
  shortcutAction,
  shortcutKeyResult,
  watchUrl,
  createToast,
} from "../radio-core.js";

const PAGE = "https://mangeshraut712.github.io";

function loadCatalog() {
  const sandbox = { window: {} };
  vm.runInNewContext(readFileSync(new URL("../songs.js", import.meta.url), "utf8"), sandbox);
  return sanitizeCatalog(sandbox.window.GANESH_SONGS);
}

test("catalog drops a second entry that plays the same video", () => {
  const songs = sanitizeCatalog([
    { id: "aaaaaaaaaaa", youtubeId: "bbbbbbbbbbb", title: "A", artist: "x" },
    { id: "ccccccccccc", youtubeId: "bbbbbbbbbbb", title: "B", artist: "y" },
    { id: "bbbbbbbbbbb", title: "C", artist: "z" },
  ]);
  assert.deepEqual(songs.map((song) => song.title), ["A"]);
});

test("catalog keeps the 30 curated tracks and drops unsafe ids", () => {
  const songs = loadCatalog();
  assert.equal(songs.length, 30);
  assert.equal(songs[0].title, "Ya Re Ya");
  assert.equal(new Set(songs.map((song) => song.id)).size, 30);
  assert.ok(songs.every((song) => song.id === song.youtubeId));

  const poisoned = sanitizeCatalog([
    {
      id: "\"><img src=x onerror=alert(1)>",
      youtubeId: "javascript:alert(1)",
      title: "<script>alert(1)</script>",
      artist: "Mallory",
    },
    {
      id: "HzGE_WaSqE4",
      youtubeId: "HzGE_WaSqE4",
      title: "Ya Re Ya",
      artist: "Rohan-Rohan",
      album: "Ventilator",
    },
    {
      id: "HzGE_WaSqE4",
      youtubeId: "HzGE_WaSqE4",
      title: "Duplicate",
      artist: "Duplicate",
    },
  ]);
  assert.equal(poisoned.length, 1);
  assert.equal(poisoned[0].title, "Ya Re Ya");
});

test("artwork and watch URLs reject injected ids", () => {
  assert.equal(artworkUrl("\"><img src=x onerror=alert(1)>", "mqdefault"), "");
  assert.equal(artworkUrl("javascript:alert(1)"), "");
  assert.equal(watchUrl("javascript:alert(1)"), "https://www.youtube.com/");
  assert.equal(watchUrl("ab cd ef ghij"), "https://www.youtube.com/");
  assert.equal(
    artworkUrl("HzGE_WaSqE4", "mqdefault"),
    "https://i.ytimg.com/vi/HzGE_WaSqE4/mqdefault.jpg",
  );
  assert.equal(artworkUrl("HzGE_WaSqE4", "not-a-size"), "https://i.ytimg.com/vi/HzGE_WaSqE4/default.jpg");
  assert.equal(watchUrl("HzGE_WaSqE4"), "https://www.youtube.com/watch?v=HzGE_WaSqE4");
});

test("saved favorites ignore malformed, duplicate, and unknown ids", () => {
  const known = ["HzGE_WaSqE4", "YiiV0XWCtFw"];
  assert.deepEqual(
    parseFavorites("[\"HzGE_WaSqE4\",\"HzGE_WaSqE4\",\"nope\",{\"<img>\":1},\"<img>\",\"YiiV0XWCtFw\"]", known),
    ["HzGE_WaSqE4", "YiiV0XWCtFw"],
  );
  assert.deepEqual(parseFavorites("{", known), []);
  assert.deepEqual(parseFavorites("{\"id\":\"HzGE_WaSqE4\"}", known), []);
  assert.deepEqual(parseFavorites(null, known), []);
});

test("repeat, volume, and mute preferences fall back safely", () => {
  assert.equal(parseRepeatMode("one"), "one");
  assert.equal(parseRepeatMode("loop"), "off");
  assert.equal(cycleRepeatMode("off"), "all");
  assert.equal(cycleRepeatMode("all"), "one");
  assert.equal(cycleRepeatMode("one"), "off");
  assert.equal(parseVolume("40"), 40);
  assert.equal(parseVolume("150"), 100);
  assert.equal(parseVolume("-5"), 0);
  assert.equal(parseVolume("nope"), 100);
  assert.equal(parseMuted("true"), true);
  assert.equal(parseMuted("false"), false);
});

test("turning shuffle off restores curated order at the current song", () => {
  const songs = [
    { id: "aaaaaaaaaaa", title: "A", artist: "a" },
    { id: "bbbbbbbbbbb", title: "B", artist: "b" },
    { id: "ccccccccccc", title: "C", artist: "c" },
  ];
  const shuffled = arrangeQueue(songs, {
    shuffle: true,
    currentId: "bbbbbbbbbbb",
    random: () => 0,
  });
  assert.equal(shuffled.index, 0);
  assert.equal(songs[shuffled.order[0]].id, "bbbbbbbbbbb");
  assert.deepEqual(shuffled.order, [1, 2, 0]);

  const restored = arrangeQueue(songs, { shuffle: false, currentId: "ccccccccccc" });
  assert.deepEqual(restored.order, [0, 1, 2]);
  assert.equal(restored.index, 2);
});

test("queue filter matches title, artist, and album without dropping the playback index", () => {
  const songs = loadCatalog();
  const order = songs.map((_, index) => index);
  const byTitle = filterQueue(songs, order, { query: "ya re ya" });
  assert.deepEqual(byTitle, [0]);
  const favoritesOnly = filterQueue(songs, order, {
    tab: "favs",
    favoriteIds: [songs[4].id, "not-a-real-id"],
  });
  assert.deepEqual(favoritesOnly, [4]);
  const byAlbum = filterQueue(songs, order, { query: "ventilator" });
  assert.deepEqual(byAlbum, [0]);
});

test("natural end, previous, and player-ready races stay on the intended track", () => {
  assert.equal(endedAction({ repeatMode: "off", index: 2, length: 3 }), "stop");
  assert.equal(endedAction({ repeatMode: "off", index: 0, length: 3 }), "next");
  assert.equal(endedAction({ repeatMode: "all", index: 2, length: 3 }), "next");
  assert.equal(endedAction({ repeatMode: "one", index: 1, length: 3 }), "restart");

  assert.deepEqual(previousAction({ currentTime: 10, index: 1, length: 3 }), { type: "restart", index: 1 });
  assert.deepEqual(previousAction({ currentTime: 1, index: 0, length: 3 }), { type: "previous", index: 2 });

  assert.deepEqual(
    playerReadyPlan({ createdVideoId: "aaaaaaaaaaa", currentVideoId: "aaaaaaaaaaa", userStarted: true }),
    { action: "stay" },
  );
  assert.deepEqual(
    playerReadyPlan({ createdVideoId: "aaaaaaaaaaa", currentVideoId: "bbbbbbbbbbb", userStarted: true }),
    { action: "load", videoId: "bbbbbbbbbbb" },
  );
  assert.deepEqual(
    playerReadyPlan({ createdVideoId: "aaaaaaaaaaa", currentVideoId: "bbbbbbbbbbb", userStarted: false }),
    { action: "cue", videoId: "bbbbbbbbbbb" },
  );
});

test("a player that already timed out is not applied when it becomes ready", () => {
  assert.deepEqual(
    playerReadyPlan({
      createdVideoId: "aaaaaaaaaaa",
      currentVideoId: "aaaaaaaaaaa",
      userStarted: true,
      superseded: true,
    }),
    { action: "ignore" },
  );
  assert.deepEqual(
    playerReadyPlan({
      createdVideoId: "aaaaaaaaaaa",
      currentVideoId: "bbbbbbbbbbb",
      userStarted: true,
      superseded: true,
    }),
    { action: "ignore" },
  );
  assert.deepEqual(
    playerReadyPlan({
      createdVideoId: "aaaaaaaaaaa",
      currentVideoId: "bbbbbbbbbbb",
      userStarted: false,
      superseded: true,
    }),
    { action: "ignore" },
  );
});

test("a delayed error from a timed-out iframe cannot skip a successful retry", async () => {
  const source = readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const attempts = [];
  const errors = [];
  let timeout;
  const createPlayer = vm.runInNewContext(
    source.slice(source.indexOf("async function createPlayer"), source.indexOf("function resetPlayerMount")) +
      "\ncreatePlayer",
    {
      loadYouTubeAPI: () => ({ Player: class {
        constructor(_id, { events }) { attempts.push({ events, target: this }); }
      } }),
      currentSong: () => ({ youtubeId: "aaaaaaaaaaa" }),
      window: { location: { origin: "https://example.org" } },
      START_SECONDS: 0, PLAYER_READY_TIMEOUT_MS: 100, userStarted: true,
      setTimeout: (callback) => { timeout = callback; },
      clearTimeout() {}, applyVolume() {}, updateMeta() {}, setProgress() {},
      playerReadyPlan, onStateChange() {}, onPlayerError: (event) => errors.push(event),
    },
  );
  const first = createPlayer();
  await Promise.resolve();
  timeout();
  await assert.rejects(first, /timed out/);
  const retry = createPlayer();
  await Promise.resolve();
  attempts[1].events.onReady(attempts[1]);
  await retry;
  attempts[0].events.onError(attempts[0]);
  assert.equal(errors.length, 0);
  attempts[1].events.onError(attempts[1]);
  assert.deepEqual(errors, [attempts[1]]);
});

test("a YouTube playback error stops the progress timer", () => {
  const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const start = app.indexOf("function onPlayerError");
  const end = app.indexOf("function loadAndPlay");
  assert.ok(start > 0 && end > start);
  const body = app.slice(start, end);
  assert.match(body, /stopProgressLoop\(\)/);
});

test("a fully failing queue stops instead of skipping forever", () => {
  assert.equal(playbackErrorDecision({ consecutiveErrors: 1, queueLength: 3 }), "skip");
  assert.equal(playbackErrorDecision({ consecutiveErrors: 2, queueLength: 3 }), "skip");
  assert.equal(playbackErrorDecision({ consecutiveErrors: 3, queueLength: 3 }), "stop");
  assert.equal(playbackErrorDecision({ consecutiveErrors: 1, queueLength: 0 }), "stop");
});

test("keyboard shortcuts do not steal buttons, fields, sliders, tabs, or an open dialog", () => {
  assert.equal(shortcutAction({ key: " ", tagName: "BUTTON" }), null);
  assert.equal(shortcutAction({ key: "Enter", tagName: "A" }), null);
  assert.equal(shortcutAction({ key: " ", tagName: "IMG", role: "button" }), null);
  assert.deepEqual(shortcutAction({ key: " ", tagName: "BODY" }), { type: "toggle-play", preventDefault: true });
  assert.equal(shortcutAction({ key: "ArrowRight", tagName: "INPUT" }), null);
  assert.equal(shortcutAction({ key: "m", role: "slider" }), null);
  assert.deepEqual(shortcutAction({ key: "ArrowRight", role: "tab" }), { type: "tab", key: "ArrowRight", preventDefault: true });
  assert.equal(shortcutAction({ key: "b", modalOpen: true }), null);
  assert.deepEqual(shortcutAction({ key: "?", modalOpen: true }), { type: "help", preventDefault: true });
  assert.equal(moveTab("all", "ArrowRight"), "favs");
  assert.equal(moveTab("favs", "ArrowRight"), "all");
  assert.equal(moveTab("favs", "Home"), "all");
  assert.equal(moveTab("all", "End"), "favs");
});

test("clock scheduling and time labels stay accurate", () => {
  assert.equal(formatTime(0), "0:00");
  assert.equal(formatTime(65), "1:05");
  assert.equal(formatTime(-4), "0:00");
  assert.equal(formatTime(Number.NaN), "0:00");
  assert.equal(msUntilNextMinute(new Date("2026-08-10T12:00:00.000Z")), 60_000);
  assert.equal(msUntilNextMinute(new Date("2026-08-10T12:00:59.500Z")), 500);
});

test("formatTime keeps sub-hour labels, hour boundaries, and invalid inputs stable", () => {
  assert.equal(formatTime(0), "0:00");
  assert.equal(formatTime(5), "0:05");
  assert.equal(formatTime(59), "0:59");
  assert.equal(formatTime(60), "1:00");
  assert.equal(formatTime(309), "5:09");
  assert.equal(formatTime(3599), "59:59");

  assert.equal(formatTime(3599.4), "59:59");
  assert.equal(formatTime(3599.6), "1:00:00");
  assert.equal(formatTime(3600), "1:00:00");
  assert.equal(formatTime(3661), "1:01:01");
  assert.equal(formatTime(3665), "1:01:05");
  assert.equal(formatTime(36000), "10:00:00");

  assert.equal(formatTime(Number.NaN), "0:00");
  assert.equal(formatTime(-1), "0:00");
  assert.equal(formatTime(Number.POSITIVE_INFINITY), "0:00");
  assert.equal(formatTime(Number.NEGATIVE_INFINITY), "0:00");
});

test("service worker bypasses third-party media and updates same-origin code from the network", () => {
  assert.equal(classifyFetch({
    requestUrl: "https://www.youtube.com/iframe_api",
    method: "GET",
    pageOrigin: PAGE,
  }), "bypass");
  assert.equal(classifyFetch({
    requestUrl: "https://i.ytimg.com/vi/HzGE_WaSqE4/hqdefault.jpg",
    method: "GET",
    pageOrigin: PAGE,
  }), "bypass");
  assert.equal(classifyFetch({
    requestUrl: "https://yt3.ggpht.com/artwork.jpg",
    method: "GET",
    pageOrigin: PAGE,
  }), "bypass");
  assert.equal(classifyFetch({
    requestUrl: "https://notyoutube.example/app.js",
    method: "GET",
    pageOrigin: PAGE,
  }), "bypass");
  assert.equal(classifyFetch({
    requestUrl: "https://mangeshraut712.github.io/ganeshai/app.js",
    method: "GET",
    pageOrigin: PAGE,
  }), "network-first");
  assert.equal(classifyFetch({
    requestUrl: "https://mangeshraut712.github.io/ganeshai/ganesh-logo.webp",
    method: "GET",
    pageOrigin: PAGE,
  }), "cache-first");
  assert.equal(classifyFetch({
    requestUrl: "https://mangeshraut712.github.io/ganeshai/app.js",
    method: "POST",
    pageOrigin: PAGE,
  }), "bypass");
  assert.equal(classifyFetch({
    requestUrl: "not a url",
    method: "GET",
    pageOrigin: PAGE,
  }), "bypass");
});

test("arrow and space shortcuts ask the page not to scroll", () => {
  assert.equal(shortcutAction({ key: "ArrowRight", tagName: "BODY" }).preventDefault, true);
  assert.equal(shortcutAction({ key: "ArrowLeft", tagName: "BODY" }).preventDefault, true);
  assert.equal(shortcutAction({ key: " ", tagName: "BODY" }).preventDefault, true);
  assert.equal(shortcutAction({ key: "Home", role: "tab" }).preventDefault, true);
  assert.equal(shortcutAction({ key: "f", tagName: "BODY" }).preventDefault, undefined);
});

test("browser shortcuts with Ctrl, Cmd or Alt are left to the browser", () => {
  assert.equal(shortcutAction({ key: "f", tagName: "BODY", modifier: true }), null);
  assert.equal(shortcutAction({ key: "r", tagName: "BODY", modifier: true }), null);
  assert.equal(shortcutAction({ key: "ArrowLeft", tagName: "BODY", modifier: true }), null);
  assert.deepEqual(shortcutAction({ key: "f", tagName: "BODY" }), { type: "favorite" });
});

test("holding a key does not repeat playback, favorite, or mandap shortcuts", () => {
  assert.equal(shortcutAction({ key: " ", tagName: "BODY", repeat: true }), null);
  assert.equal(shortcutAction({ key: "ArrowRight", tagName: "BODY", repeat: true }), null);
  assert.equal(shortcutAction({ key: "ArrowLeft", tagName: "BODY", repeat: true }), null);
  assert.equal(shortcutAction({ key: "m", tagName: "BODY", repeat: true }), null);
  assert.equal(shortcutAction({ key: "f", tagName: "BODY", repeat: true }), null);
  assert.equal(shortcutAction({ key: "b", tagName: "BODY", repeat: true }), null);
  assert.equal(shortcutAction({ key: "k", tagName: "BODY", repeat: true }), null);
  assert.equal(shortcutAction({ key: "r", tagName: "BODY", repeat: true }), null);
  assert.equal(shortcutAction({ key: "s", tagName: "BODY", repeat: true }), null);
  assert.deepEqual(shortcutAction({ key: " ", tagName: "BODY", repeat: false }), { type: "toggle-play", preventDefault: true });
  assert.deepEqual(shortcutAction({ key: "b", tagName: "BODY" }), { type: "bell" });
});

function fakeToastElement() {
  const classes = new Set();
  const media = {};
  return {
    hidden: true,
    textContent: "",
    classList: {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name),
    },
  };
}

function createClock() {
  let now = 0;
  let nextId = 1;
  const timers = new Map();
  function setTimeoutFn(fn, ms) {
    const id = nextId++;
    timers.set(id, { fn, due: now + Number(ms) });
    return id;
  }
  function clearTimeoutFn(id) {
    timers.delete(id);
  }
  function flush(ms) {
    const target = now + ms;
    while (true) {
      let soonest = null;
      for (const [id, timer] of timers) {
        if (timer.due <= target && (soonest === null || timer.due < soonest.due)) {
          soonest = { id, ...timer };
        }
      }
      if (!soonest) {
        now = target;
        return;
      }
      now = soonest.due;
      timers.delete(soonest.id);
      soonest.fn();
    }
  }
  return { setTimeoutFn, clearTimeoutFn, flush, pending: () => timers.size };
}

function fakeYouTubeLoader() {
  const clock = createClock();
  const scripts = [];
  const win = {};
  const doc = {
    createElement: () => ({ remove() { this.removed = true; } }),
    head: { appendChild: (script) => scripts.push(script) },
  };
  return {
    clock, scripts, win,
    options: { win, doc, setTimeoutFn: clock.setTimeoutFn, clearTimeoutFn: clock.clearTimeoutFn },
  };
}

test("a stalled YouTube API load rejects and allows a later attempt", async () => {
  const { clock, scripts, win, options } = fakeYouTubeLoader();
  let outcome = "pending";
  const promise = loadYouTubeAPI(options).then(
    () => { outcome = "ready"; },
    (error) => { outcome = error.message; },
  );
  clock.flush(14_999);
  await Promise.resolve();
  assert.equal(outcome, "pending");
  clock.flush(1);
  await Promise.resolve();
  assert.match(outcome, /timed out/i);
  await promise;
  assert.equal(scripts[0].removed, true);
  assert.equal(win.onYouTubeIframeAPIReady, undefined);
  assert.equal(clock.pending(), 0);

  win.YT = { Player: class {} };
  assert.equal(await loadYouTubeAPI(options), win.YT);
  assert.equal(scripts.length, 1);
  assert.equal(clock.pending(), 0);
});

test("YouTube readiness clears the deadline and chains an existing callback", async () => {
  const { clock, win, options } = fakeYouTubeLoader();
  let previousCalls = 0;
  const previous = () => { previousCalls++; };
  win.onYouTubeIframeAPIReady = previous;
  const promise = loadYouTubeAPI(options);
  clock.flush(14_999);
  win.YT = { Player: class {} };
  win.onYouTubeIframeAPIReady();
  assert.equal(await promise, win.YT);
  assert.equal(previousCalls, 1);
  assert.equal(clock.pending(), 0);
  assert.equal(win.onYouTubeIframeAPIReady, previous);
  clock.flush(20_000);
});

test("a YouTube script failure clears the timer and callback", async () => {
  const { clock, scripts, win, options } = fakeYouTubeLoader();
  const promise = loadYouTubeAPI(options);
  const rejected = assert.rejects(promise, /failed to load/);
  scripts[0].onerror();
  await rejected;
  assert.equal(clock.pending(), 0);
  assert.equal(win.onYouTubeIframeAPIReady, undefined);
  assert.equal(scripts[0].removed, true);
});

test("an expired YouTube loader still forwards to the callback it wrapped", async () => {
  const { clock, win, options } = fakeYouTubeLoader();
  let calls = 0;
  win.onYouTubeIframeAPIReady = () => { calls++; };
  const first = assert.rejects(loadYouTubeAPI(options), /timed out/);
  clock.flush(5_000);
  const second = loadYouTubeAPI(options);
  clock.flush(10_000);
  await first;
  win.YT = { Player: class {} };
  win.onYouTubeIframeAPIReady();
  assert.equal(await second, win.YT);
  assert.equal(calls, 1);
  assert.equal(clock.pending(), 0);
});

test("late callbacks from an expired YouTube attempt cannot settle its retry", async () => {
  const { clock, win, options } = fakeYouTubeLoader();
  const first = loadYouTubeAPI(options);
  const lateCallback = win.onYouTubeIframeAPIReady;
  const firstRejected = assert.rejects(first, /timed out/);
  clock.flush(15_000);
  // Observe the rejection without awaiting a promise that is pending before the fix.
  await Promise.resolve();
  assert.equal(clock.pending(), 0);
  assert.equal(win.onYouTubeIframeAPIReady, undefined);
  await firstRejected;
  let ready = false;
  const second = loadYouTubeAPI(options).then(() => { ready = true; });
  lateCallback();
  await Promise.resolve();
  assert.equal(ready, false);
  win.YT = { Player: class {} };
  win.onYouTubeIframeAPIReady();
  await second;
  assert.equal(ready, true);
  assert.equal(clock.pending(), 0);
});

test("a later toast is not hidden by the previous toast's delayed hide", () => {
  const el = fakeToastElement();
  const clock = createClock();
  const toast = createToast(el, {
    setTimeoutFn: clock.setTimeoutFn,
    clearTimeoutFn: clock.clearTimeoutFn,
    raf: (callback) => callback(),
    hideDelay: 280,
  });

  toast.show("first", 2600);
  clock.flush(2600);
  assert.equal(el.classList.contains("show"), false);
  assert.equal(el.hidden, false);

  toast.show("second", 2600);
  assert.equal(el.hidden, false);
  assert.equal(el.textContent, "second");
  assert.equal(el.classList.contains("show"), true);

  // The first toast's 280ms hide would fire here if it were not cancelled.
  clock.flush(280);
  assert.equal(el.hidden, false);
  assert.equal(el.textContent, "second");
  assert.equal(el.classList.contains("show"), true);

  clock.flush(2600);
  assert.equal(el.classList.contains("show"), false);
  clock.flush(280);
  assert.equal(el.hidden, true);
});

test("a single toast hides after its duration and fade", () => {
  const el = fakeToastElement();
  const clock = createClock();
  const toast = createToast(el, {
    setTimeoutFn: clock.setTimeoutFn,
    clearTimeoutFn: clock.clearTimeoutFn,
    raf: (callback) => callback(),
    hideDelay: 280,
  });
  toast.show("only", 1000);
  assert.equal(el.hidden, false);
  assert.equal(el.textContent, "only");
  clock.flush(999);
  assert.equal(el.hidden, false);
  assert.equal(el.classList.contains("show"), true);
  clock.flush(1);
  assert.equal(el.classList.contains("show"), false);
  assert.equal(el.hidden, false);
  clock.flush(280);
  assert.equal(el.hidden, true);
});

test("a held shortcut key is not acted on again but its default scrolling is still prevented", () => {
  for (const key of [" ", "ArrowRight", "ArrowLeft", "m", "f", "b", "k", "r", "s"]) {
    assert.deepEqual(shortcutKeyResult({ key, tagName: "BODY", repeat: true }), { type: "suppress-repeat" }, key);
  }
  assert.deepEqual(shortcutKeyResult({ key: " ", tagName: "BODY", repeat: false }), { type: "toggle-play", preventDefault: true });
  assert.deepEqual(shortcutKeyResult({ key: "b", tagName: "BODY" }), { type: "bell" });
  // Keys and contexts the app does not handle keep their browser default.
  assert.equal(shortcutKeyResult({ key: "x", tagName: "BODY", repeat: true }), null);
  assert.equal(shortcutKeyResult({ key: " ", tagName: "BODY", repeat: true, modifier: true }), null);
  assert.equal(shortcutKeyResult({ key: " ", tagName: "INPUT", repeat: true }), null);
  assert.equal(shortcutKeyResult({ key: " ", tagName: "DIV", editable: true, repeat: true }), null);
  assert.equal(shortcutKeyResult({ key: " ", tagName: "BUTTON", repeat: true }), null);
});

test("queue search matches the catalog ellipsis with ordinary typed periods", () => {
  const songs = loadCatalog();
  const order = songs.map((_, index) => index);
  const index = songs.findIndex((song) => song.album.includes("Me Yetoy…"));
  assert.notEqual(index, -1);
  assert.deepEqual(filterQueue(songs, order, { query: "yetoy…" }), [index]);
  assert.deepEqual(filterQueue(songs, order, { query: "  YETOY...  " }), [index]);
  assert.deepEqual(filterQueue(songs, order, { query: "yetoy...", tab: "favs" }), []);
  assert.ok(songs[index].album.includes("…"));
});

test("a failing last track ends the playlist when repeat is off, like endedAction", () => {
  // A failing last track must not wrap to track 1 when repeat is off (matches endedAction).
  assert.equal(
    playbackErrorDecision({ consecutiveErrors: 1, queueLength: 30, repeatMode: "off", index: 29 }),
    "end",
  );
  assert.equal(
    playbackErrorDecision({ consecutiveErrors: 1, queueLength: 30, repeatMode: "all", index: 29 }),
    "skip",
  );
  assert.equal(
    playbackErrorDecision({ consecutiveErrors: 1, queueLength: 30, repeatMode: "off", index: 10 }),
    "skip",
  );
});

function scrubHarness(repeatMode = "one") {
  const events = [];
  const source = readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const seeks = [];
  const fill = { style: {} };
  const attributes = {};
  const currentTime = {};
  const classes = new Set();
  const media = {};
  const song = { youtubeId: "aaaaaaaaaaa" };
  const total = {};
  const player = {
    getVideoData: () => ({ video_id: "aaaaaaaaaaa" }),
    getDuration: () => 100, getCurrentTime: () => 10, seekTo: (time) => seeks.push(time),
  };
  const scrub = {
    setAttribute(name, value) { attributes[name] = value; },
    classList: { add: (name) => classes.add(name), remove: (name) => classes.delete(name) },
    querySelector: () => ({ getBoundingClientRect: () => ({ left: 0, width: 100 }) }),
  };
  const controls = vm.runInNewContext(
    source.slice(source.indexOf("let progressTimer"), source.indexOf("const toast =")) +
    source.slice(source.indexOf("function setupMediaSessionActions"), source.indexOf("function applyVolume")) +
    source.slice(source.indexOf("function onStateChange"), source.indexOf("function onPlayerError")) +
    source.slice(source.indexOf("function setProgress"), source.indexOf("function startProgressLoop")) +
    source.slice(source.indexOf("function loadAndPlay"), source.indexOf("function togglePlay")) +
    source.slice(source.indexOf("function playPrev"), source.indexOf("function spawnPetals")) +
    "\nsetupMediaSessionActions(); ({ onScrubStart, onScrubMove, onScrubEnd, onScrubKey, tickProgress, playPrev, loadAndPlay, onStateChange })",
    {
      ready: true, formatTime, player, previousAction, URL, index: 0, order: [0],
      navigator: { mediaSession: { setActionHandler(name, handler) { media[name] = handler; } } },
      window: { YT: { PlayerState: { ENDED: 0 } } }, endedAction, repeatMode,
      stopProgressLoop() { events.push("stop"); }, setPlayingUI() {},
      playNext() { events.push("next"); }, showToast(message) { events.push(message); },
      currentSong: () => song, updateMeta() {}, ensurePlayer() { events.push("load"); },
      el: { scrub, fill, knob: { style: {} }, currentTime, duration: total },
    },
  );
  return { ...controls, fill, seeks, attributes, player, currentTime, classes, media, song, total, events };
}

test("a second pointer cannot move, cancel or finish another pointer's seek", () => {
  const { onScrubStart, onScrubMove, onScrubEnd, fill, seeks } = scrubHarness();
  onScrubStart({ pointerId: 0, clientX: 25, button: 0, preventDefault() {} });
  onScrubStart({ pointerId: 2, clientX: 75, button: 0, preventDefault() {} });
  onScrubMove({ pointerId: 2, clientX: 80 });
  assert.equal(fill.style.width, "25%");
  onScrubEnd({ type: "pointerup", pointerId: 2, clientX: 90 });
  onScrubEnd({ type: "pointercancel", pointerId: 3 });
  assert.deepEqual(seeks, []);
  onScrubMove({ pointerId: 0, clientX: 50 });
  assert.equal(fill.style.width, "50%");
  onScrubEnd({ type: "pointerup", pointerId: 0, clientX: 60 });
  assert.deepEqual(seeks, [60]);
});

test("cancelling a seek releases the control without seeking", () => {
  const { onScrubStart, onScrubEnd, seeks } = scrubHarness();
  onScrubStart({ pointerId: 1, clientX: 25, button: 0, preventDefault() {} });
  onScrubEnd({ type: "pointercancel", pointerId: 1 });
  onScrubEnd({ type: "pointerup", pointerId: 1, clientX: 60 });
  assert.deepEqual(seeks, []);
  onScrubStart({ pointerId: 4, clientX: 50, button: 0, preventDefault() {} });
  onScrubEnd({ type: "pointerup", pointerId: 4, clientX: 75 });
  assert.deepEqual(seeks, [75]);
});

test("releasing an unrelated pointer does not commit a seek", () => {
  const { onScrubStart, onScrubEnd, seeks } = scrubHarness();
  onScrubStart({ pointerId: 1, clientX: 10, button: 0, preventDefault() {} });
  onScrubEnd({ type: "pointerup", pointerId: 2, clientX: 90 });
  assert.deepEqual(seeks, []);
  onScrubEnd({ type: "pointerup", pointerId: 1, clientX: 20 });
  assert.deepEqual(seeks, [20]);
});

test("a secondary mouse button does not start a seek", () => {
  const { onScrubStart, onScrubEnd, seeks } = scrubHarness();
  onScrubStart({ pointerId: 1, clientX: 25, button: 2, preventDefault() {} });
  onScrubEnd({ type: "pointerup", pointerId: 1, clientX: 25 });
  assert.deepEqual(seeks, []);
});

test("a Control-click leaves the mouse context menu alone without seeking", () => {
  const { onScrubStart, onScrubEnd, seeks } = scrubHarness();
  let prevented = false;
  onScrubStart({
    pointerId: 1, pointerType: "mouse", clientX: 25, button: 0, ctrlKey: true,
    preventDefault() { prevented = true; },
  });
  onScrubEnd({ type: "pointerup", pointerId: 1, clientX: 25 });
  assert.deepEqual(seeks, []);
  assert.equal(prevented, false);
});

test("primary mouse and touch gestures still seek", () => {
  const { onScrubStart, onScrubEnd, seeks } = scrubHarness();
  for (const pointerType of ["mouse", "touch"]) {
    onScrubStart({ pointerId: 1, pointerType, clientX: 25, button: 0, preventDefault() {} });
    onScrubEnd({ type: "pointerup", pointerId: 1, clientX: 50 });
  }
  assert.deepEqual(seeks, [50, 50]);
});

test("seek preview keeps the slider and accessible time in sync until cancellation", () => {
  const { onScrubStart, onScrubMove, onScrubEnd, tickProgress, fill, attributes, player } = scrubHarness();
  tickProgress();
  onScrubStart({ pointerId: 1, clientX: 25, button: 0, preventDefault() {} });
  assert.equal(attributes["aria-valuenow"], "25");
  assert.equal(attributes["aria-valuetext"], "0:25 of 1:40");
  onScrubMove({ pointerId: 1, clientX: 75 });
  player.getCurrentTime = () => 12;
  tickProgress();
  assert.equal(fill.style.width, "75%");
  assert.equal(attributes["aria-valuenow"], "75");
  assert.equal(attributes["aria-valuetext"], "1:15 of 1:40");
  onScrubEnd({ type: "pointercancel", pointerId: 1 });
  assert.equal(fill.style.width, "12%");
  assert.equal(attributes["aria-valuenow"], "12");
  assert.equal(attributes["aria-valuetext"], "0:12 of 1:40");
});

test("seek preview falls back to percent when duration is unavailable and clears on release", () => {
  const { onScrubStart, onScrubEnd, attributes, seeks, player, currentTime } = scrubHarness();
  player.getDuration = () => Infinity;
  onScrubStart({ pointerId: 1, clientX: 50, button: 0, preventDefault() {} });
  assert.equal(attributes["aria-valuenow"], "50");
  assert.equal(attributes["aria-valuetext"], "50%");
  assert.equal(currentTime.textContent, "50%");
  onScrubEnd({ type: "pointerup", pointerId: 1, clientX: 50 });
  assert.deepEqual(seeks, []);
  assert.equal(attributes["aria-valuenow"], "0");
});

test("seek progress survives a transient player read failure and resumes on the next tick", () => {
  const { tickProgress, player, currentTime, attributes } = scrubHarness();
  tickProgress();
  player.getCurrentTime = () => { throw new Error("loading"); };
  tickProgress();
  assert.equal(currentTime.textContent, "0:10");
  player.getCurrentTime = () => 13;
  player.getDuration = () => { throw new Error("loading"); };
  tickProgress();
  assert.equal(attributes["aria-valuetext"], "0:10 of 1:40");
  player.getDuration = () => 100;
  tickProgress();
  assert.equal(attributes["aria-valuetext"], "0:13 of 1:40");
});

test("a cancelled seek restores confirmed progress when the player cannot be read", () => {
  const { onScrubStart, onScrubEnd, tickProgress, player, attributes, fill } = scrubHarness();
  tickProgress();
  onScrubStart({ pointerId: 1, clientX: 75, button: 0, preventDefault() {} });
  player.getCurrentTime = () => { throw new Error("loading"); };
  onScrubEnd({ type: "pointercancel", pointerId: 1 });
  assert.equal(fill.style.width, "10%");
  assert.equal(attributes["aria-valuetext"], "0:10 of 1:40");
});

for (const action of ["loadAndPlay", "playPrev"]) {
  test(`${action} resets a seek preview and ignores the stale release`, () => {
    const controls = scrubHarness();
    controls.onScrubStart({ pointerId: 1, clientX: 75, button: 0, preventDefault() {} });
    controls[action](false);
    controls.onScrubEnd({ type: "pointerup", pointerId: 1, clientX: 50 });
    assert.deepEqual(controls.seeks, action === "playPrev" ? [0] : []);
    assert.equal(controls.classes.has("is-dragging"), false);
    assert.equal(controls.fill.style.width, "0%");
    assert.equal(controls.attributes["aria-valuenow"], "0");
  });
}

test("a media session seek supersedes the pending pointer release", () => {
  const controls = scrubHarness();
  controls.tickProgress();
  controls.onScrubStart({ pointerId: 1, clientX: 75, button: 0, preventDefault() {} });
  controls.player.getDuration = () => 0;
  controls.media.seekto({ seekTime: 40 });
  controls.player.getDuration = () => 100;
  controls.onScrubEnd({ type: "pointerup", pointerId: 1, clientX: 50 });
  assert.deepEqual(controls.seeks, [40]);
  assert.equal(controls.attributes["aria-valuetext"], "0:40 of 1:40");
});

test("seek preview retains the track duration across failed reads but never across a load", () => {
  const controls = scrubHarness();
  controls.tickProgress();
  controls.player.getDuration = () => { throw new Error("loading"); };
  controls.onScrubStart({ pointerId: 1, clientX: 25, button: 0, preventDefault() {} });
  assert.equal(controls.attributes["aria-valuetext"], "0:25 of 1:40");
  controls.onScrubMove({ pointerId: 1, clientX: 60 });
  assert.equal(controls.attributes["aria-valuetext"], "1:00 of 1:40");
  controls.onScrubEnd({ type: "pointerup", pointerId: 1, clientX: 60 });
  controls.loadAndPlay(false);
  controls.onScrubStart({ pointerId: 2, clientX: 75, button: 0, preventDefault() {} });
  assert.equal(controls.attributes["aria-valuetext"], "75%");
  controls.onScrubEnd({ type: "pointerup", pointerId: 2, clientX: 75 });
  assert.deepEqual(controls.seeks, [60]);
});

for (const action of ["previous", "repeat"]) {
  test(`${action} restart keeps the last known duration after seeking`, () => {
    const controls = scrubHarness();
    controls.tickProgress();
    controls.player.getDuration = () => 0;
    controls.player.playVideo = () => {};
    if (action === "repeat") controls.onStateChange({ data: 0 });
    else controls.playPrev();
    controls.tickProgress();
    assert.deepEqual(controls.seeks, [0]);
    assert.equal(controls.attributes["aria-valuetext"], "0:00 of 1:40");
  });
}

test("keyboard seek reads duration once and uses the last confirmed elapsed time on failure", () => {
  const controls = scrubHarness();
  controls.tickProgress();
  let reads = 0;
  controls.player.getDuration = () => ++reads === 1 ? 100 : 200;
  controls.player.getCurrentTime = () => { throw new Error("loading"); };
  controls.onScrubKey({ key: "ArrowRight", preventDefault() {} });
  assert.equal(reads, 1);
  assert.deepEqual(controls.seeks, [15]);
});

test("a seek can use a duration first learned during the drag", () => {
  const controls = scrubHarness();
  controls.onScrubStart({ pointerId: 1, clientX: 25, button: 0, preventDefault() {} });
  controls.player.getDuration = () => 0;
  controls.onScrubMove({ pointerId: 1, clientX: 45 });
  assert.equal(controls.attributes["aria-valuetext"], "0:45 of 1:40");
  controls.onScrubEnd({ type: "pointerup", pointerId: 1, clientX: 60 });
  assert.deepEqual(controls.seeks, [60]);
});

test("failed external seek restores confirmed progress and clears an unfinished drag", () => {
  const controls = scrubHarness();
  controls.tickProgress();
  controls.onScrubStart({ pointerId: 1, clientX: 75, button: 0, preventDefault() {} });
  const seek = controls.player.seekTo;
  controls.player.seekTo = () => { throw new Error("loading"); };
  controls.media.seekto({ seekTime: 40 });
  controls.player.seekTo = seek;
  controls.onScrubEnd({ type: "pointerup", pointerId: 1, clientX: 50 });
  assert.deepEqual(controls.seeks, []);
  assert.equal(controls.attributes["aria-valuetext"], "0:10 of 1:40");
});

test("a seek cannot reuse the previous video's duration while the player switches tracks", () => {
  const controls = scrubHarness();
  controls.tickProgress();
  controls.song.youtubeId = "bbbbbbbbbbb";
  controls.loadAndPlay(false);
  controls.tickProgress();
  controls.onScrubStart({ pointerId: 1, clientX: 25, button: 0, preventDefault() {} });
  controls.media.seekto({ seekTime: 20 });
  controls.player.getVideoData = () => ({ video_id: controls.song.youtubeId });
  controls.player.getDuration = () => 0;
  controls.onScrubEnd({ type: "pointerup", pointerId: 1, clientX: 50 });
  controls.onScrubKey({ key: "End", preventDefault() {} });
  assert.deepEqual(controls.seeks, []);
  assert.equal(controls.currentTime.textContent, "0:00");
  controls.player.getDuration = () => 80;
  controls.onScrubKey({ key: "End", preventDefault() {} });
  assert.deepEqual(controls.seeks, [80]);
});

test("a media seek with unknown duration preserves elapsed time until the next valid tick", () => {
  const controls = scrubHarness();
  controls.player.getDuration = () => 0;
  controls.media.seekto({ seekTime: 70 });
  controls.tickProgress();
  assert.deepEqual(controls.seeks, [70]);
  assert.equal(controls.currentTime.textContent, "1:10");
  assert.equal(controls.total.textContent, "--:--");
  assert.equal(controls.attributes["aria-valuetext"], "1:10 elapsed");
  controls.player.getDuration = () => 100;
  controls.player.getCurrentTime = () => 72;
  controls.tickProgress();
  assert.equal(controls.attributes["aria-valuetext"], "1:12 of 1:40");
});

test("a seek waits for identifiable player metadata and recovers on the matching video", () => {
  const controls = scrubHarness();
  controls.player.getVideoData = () => { throw new Error("loading"); };
  controls.media.seekto({ seekTime: 30 });
  controls.player.getVideoData = () => ({});
  controls.tickProgress();
  controls.onScrubKey({ key: "End", preventDefault() {} });
  assert.deepEqual(controls.seeks, []);
  controls.player.getVideoData = () => ({ video_id: controls.song.youtubeId });
  controls.media.seekto({ seekTime: 30 });
  assert.deepEqual(controls.seeks, [30]);
});

test("a player with only a video URL still checks the track before a seek", () => {
  const controls = scrubHarness();
  delete controls.player.getVideoData;
  controls.player.getVideoUrl = () => "https://example.org/watch?v=bbbbbbbbbbb";
  controls.media.seekto({ seekTime: 30 });
  assert.deepEqual(controls.seeks, []);
  controls.player.getVideoUrl = () => "https://example.org/watch?v=aaaaaaaaaaa";
  controls.media.seekto({ seekTime: 30 });
  assert.deepEqual(controls.seeks, [30]);
});

test("seek falls back to the video URL for empty or throwing metadata, never a conflicting id", () => {
  const controls = scrubHarness();
  controls.player.getVideoUrl = () => "https://example.org/watch?v=aaaaaaaaaaa";
  controls.player.getVideoData = () => ({ video_id: "" });
  controls.media.seekto({ seekTime: 30 });
  controls.player.getVideoData = () => { throw new Error("loading"); };
  controls.media.seekto({ seekTime: 40 });
  controls.player.getVideoData = () => ({ video_id: "bbbbbbbbbbb" });
  controls.media.seekto({ seekTime: 50 });
  assert.deepEqual(controls.seeks, [30, 40]);
});

test("previous restarts from confirmed elapsed time if video identity is temporarily unavailable", () => {
  const controls = scrubHarness();
  controls.tickProgress();
  controls.player.getVideoData = () => ({});
  controls.player.getCurrentTime = () => 0;
  controls.playPrev();
  assert.deepEqual(controls.seeks, [0]);
  assert.equal(controls.attributes["aria-valuetext"], "0:00 of 1:40");
  controls.loadAndPlay(false);
  controls.player.getCurrentTime = () => 60;
  controls.playPrev();
  assert.deepEqual(controls.seeks, [0]);
  assert.deepEqual(controls.events, ["load"]);
});

test("an ended event with unavailable metadata still restarts repeat-one", () => {
  const controls = scrubHarness();
  controls.tickProgress();
  controls.player.getVideoData = () => { throw new Error("loading"); };
  controls.player.playVideo = () => controls.events.push("play");
  controls.onStateChange({ data: 0 });
  assert.deepEqual(controls.events, ["stop", "play"]);
  assert.deepEqual(controls.seeks, [0]);
  assert.equal(controls.attributes["aria-valuetext"], "0:00 of 1:40");
});

test("an ended event accepts unknown identity but ignores a known previous video", () => {
  const controls = scrubHarness("all");
  controls.player.getVideoData = () => ({ video_id: "bbbbbbbbbbb" });
  controls.onStateChange({ data: 0 });
  assert.deepEqual(controls.events, []);
  controls.player.getVideoData = () => ({});
  controls.onStateChange({ data: 0 });
  assert.deepEqual(controls.events, ["stop", "next"]);
});
