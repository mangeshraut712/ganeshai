import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { endedAction, playbackErrorDecision, playerReadyPlan } from "../radio-core.js";

const source = readFileSync(new URL("../app.js", import.meta.url), "utf8");

function fixture() {
  const attempts = [];
  const song = { youtubeId: "AAAAAAAAAAA" };
  const timers = new Map();
  const states = [];
  const actions = {};
  const calls = [];
  const playerStates = { PLAYING: 1, PAUSED: 2, BUFFERING: 3, ENDED: 0 };
  let skips = 0;
  const create = vm.runInNewContext(
    source.slice(source.indexOf("function setupMediaSessionActions"), source.indexOf("function applyVolume")) +
      source.slice(source.indexOf("async function createPlayer"), source.indexOf("function loadAndPlay")) +
      source.slice(source.indexOf("function togglePlay"), source.indexOf("function playNext")) +
      "\nsetupMediaSessionActions(); ({ createPlayer, togglePlay })",
    {
      loadYouTubeAPI: () => ({ Player: class {
        loadVideoById({ videoId }) { calls.push("load:" + videoId); }
        cueVideoById({ videoId }) { calls.push("cue:" + videoId); }
        getPlayerState() { return this.state ?? playerStates.BUFFERING; }
        playVideo() { calls.push("play"); }
        pauseVideo() { calls.push("pause"); }
        constructor(_id, { events }) { attempts.push({ events, target: this }); }
      } }),
      window: { location: { origin: "https://example.org" }, YT: { PlayerState: playerStates } },
      navigator: { mediaSession: { setActionHandler(name, fn) { actions[name] = fn; } } },
      playerPromise: null, playing: false, startState: "idle", awaitingTrack: false, ready: false, player: null, userStarted: true, skipTimer: null, consecutiveErrors: 0,
      START_SECONDS: 0, PLAYER_READY_TIMEOUT_MS: 15000, order: [0, 1], index: 0, repeatMode: "off",
      currentSong: () => ({ ...song }), playerMatchesSong: () => !song.mismatch,
      setTimeout(fn, delay) { timers.set(fn, delay); return fn; },
      clearTimeout(fn) { timers.delete(fn); },
      applyVolume() {}, updateMeta() {}, setProgress() {}, showToast() {},
      stopProgressLoop() {}, startProgressLoop() {}, tickProgress() {},
      setPlayingUI(value) { states.push(value); },
      setBufferingUI(busy) { states.push(busy ? "busy" : "idle"); },
      playNext() { skips++; },
      playerReadyPlan, endedAction, playbackErrorDecision,
    },
  );
  function advance() {
    for (const fn of [...timers.keys()]) {
      timers.delete(fn);
      fn();
    }
  }
  async function start(expire = false) {
    const pending = create.createPlayer();
    await Promise.resolve();
    const attempt = attempts.at(-1);
    if (expire) {
      advance();
      await assert.rejects(pending, /timed out/);
    } else {
      attempt.events.onReady(attempt);
      await pending;
    }
    return attempt;
  }
  return { attempts, song, start, advance, states, actions, calls, toggle: create.togglePlay, skips: () => skips };
}

test("expired iframe events cannot change the replacement player or queue", async () => {
  const f = fixture();
  const old = await f.start(true);
  const active = await f.start();
  active.events.onStateChange({ ...active, data: 1 });
  for (const data of [2, 3, 0, 1]) old.events.onStateChange({ ...old, data });
  old.events.onAutoplayBlocked?.(old);
  assert.deepEqual(f.states, [true]);
  assert.equal(f.skips(), 0);
  active.events.onStateChange({ ...active, data: 0 });
  assert.equal(f.skips(), 1);
});

for (const recovered of [false, true]) {
  test(recovered ? "playing cancels the error skip" : "unrecovered errors still skip once", async () => {
    const f = fixture();
    const active = await f.start();
    active.events.onError({ ...active, data: 5 });
    if (recovered) active.events.onStateChange({ ...active, data: 1 });
    f.advance();
    assert.equal(f.skips(), recovered ? 0 : 1);
  });
}

test("a blocked start leaves the current track paused for manual retry", async () => {
  const f = fixture();
  const active = await f.start();
  active.events.onStateChange({ ...active, data: 3 });
  active.events.onAutoplayBlocked?.(active);
  f.advance();
  assert.deepEqual(f.states, ["busy", false]);
  assert.equal(f.skips(), 0);
});

test("system Play never pauses buffering and system Pause stops it", async () => {
  const f = fixture();
  const active = await f.start();
  active.events.onStateChange({ ...active, data: 3 });
  f.actions.play();
  assert.deepEqual(f.calls, []);
  f.actions.pause();
  assert.deepEqual(f.calls, ["pause"]);
});

test("Play retries a blocked start even if the iframe still reports buffering", async () => {
  const f = fixture();
  const active = await f.start();
  active.events.onAutoplayBlocked(active);
  f.toggle();
  assert.deepEqual(f.calls, ["play"]);
});

for (const changed of [false, true]) {
  for (const sequence of ["play", "play play", "play pause", "play pause pause", "play pause play"]) {
    test(`pending ${sequence} on ${changed ? "changed" : "same"} track honors the last command`, async () => {
      const f = fixture();
      f.actions.play();
      await new Promise(setImmediate);
      if (changed) f.song.youtubeId = "BBBBBBBBBBB";
      for (const action of sequence.split(" ").slice(1)) f.actions[action]();
      assert.equal(f.attempts.length, 1);
      const active = f.attempts[0];
      active.events.onReady(active);
      await new Promise(setImmediate);
      const paused = sequence.endsWith("pause");
      if (changed) assert.deepEqual(f.calls, [(paused ? "cue:" : "load:") + f.song.youtubeId]);
      else assert.deepEqual(f.calls, paused ? [] : ["play"]);
      if (paused) assert.equal(f.states.at(-1), "idle");
    });
  }
}

test("buffering after a blocked start does not hide the retry action", async () => {
  const f = fixture();
  const active = await f.start();
  active.events.onAutoplayBlocked(active);
  active.events.onStateChange({ ...active, data: 3 });
  assert.deepEqual(f.states, [false]);
  f.actions.play();
  active.events.onStateChange({ ...active, data: 3 });
  assert.deepEqual(f.states, [false, "busy"]);
});

test("a late block cannot disable Pause after playback has started", async () => {
  const f = fixture();
  const active = await f.start();
  active.target.state = 1;
  active.events.onStateChange({ ...active, data: 1 });
  active.events.onAutoplayBlocked(active);
  f.actions.pause();
  assert.deepEqual(f.states, [true]);
  assert.deepEqual(f.calls, ["pause"]);
});

for (const event of ["block", "previous video playing"]) {
  test(`a late ${event} cannot cancel the failed track's skip`, async () => {
    const f = fixture();
    const active = await f.start();
    active.events.onError({ ...active, data: 5 });
    if (event === "block") active.events.onAutoplayBlocked(active);
    else {
      f.song.mismatch = true;
      active.events.onStateChange({ ...active, data: 1 });
    }
    f.advance();
    assert.equal(f.skips(), 1);
    assert.deepEqual(f.states, [false]);
  });
}

async function switchDuringSetup() {
  const f = fixture();
  f.actions.play();
  await new Promise(setImmediate);
  f.song.youtubeId = "BBBBBBBBBBB";
  f.song.mismatch = true;
  const active = f.attempts[0];
  active.events.onReady(active);
  await new Promise(setImmediate);
  f.states.length = 0;
  assert.deepEqual(f.calls, ["load:BBBBBBBBBBB"]);
  return { f, active };
}

test("a track switch can start before the video id catches up", async () => {
  const { f, active } = await switchDuringSetup();
  active.events.onStateChange({ ...active, data: 1 });
  assert.deepEqual(f.states, [true]);
});

for (const state of [1, 3]) {
  test(`blocked track switch allows retry with stale player state ${state}`, async () => {
    const { f, active } = await switchDuringSetup();
    active.target.state = state;
    active.events.onAutoplayBlocked(active);
    assert.deepEqual(f.states, [false]);
    f.actions.play();
    assert.deepEqual(f.calls, ["load:BBBBBBBBBBB", "play"]);
  });
}

test("Pause while buffering leaves Play available even if a block arrives later", async () => {
  const f = fixture();
  const active = await f.start();
  active.events.onStateChange({ ...active, data: 3 });
  f.actions.pause();
  active.events.onAutoplayBlocked(active);
  active.events.onStateChange({ ...active, data: 3 });
  f.actions.play();
  assert.deepEqual(f.calls, ["pause", "play"]);
  assert.equal(f.states.at(-1), false);
});

for (const reason of ["block", "pause"]) {
  test(`playing after a switch and ${reason} restores Pause before metadata updates`, async () => {
    const { f, active } = await switchDuringSetup();
    active.events.onStateChange({ ...active, data: 3 });
    if (reason === "block") active.events.onAutoplayBlocked(active);
    else f.actions.pause();
    active.target.state = 1;
    active.events.onStateChange({ ...active, data: 1 });
    assert.equal(f.states.at(-1), true);
    f.toggle();
    assert.equal(f.calls.at(-1), "pause");
  });
}

test("a paused cue ignores stale playing from the previously created video", async () => {
  const f = fixture();
  f.actions.play();
  await new Promise(setImmediate);
  f.song.youtubeId = "BBBBBBBBBBB";
  f.song.mismatch = true;
  f.actions.pause();
  const active = f.attempts[0];
  active.events.onReady(active);
  await new Promise(setImmediate);
  assert.deepEqual(f.calls, ["cue:BBBBBBBBBBB"]);
  f.states.length = 0;
  active.target.state = 2;
  active.events.onStateChange({ ...active, data: 1 });
  assert.deepEqual(f.states, []);
  f.toggle();
  assert.equal(f.calls.at(-1), "play");
  active.events.onStateChange({ ...active, data: 1 });
  assert.equal(f.states.at(-1), true);
});
