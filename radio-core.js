/**
 * Playback helpers, catalog, and caching rules for Ganeshotsav Radio.
 * Shared by the page, the service worker, and the node test suite.
 */

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const ARTWORK_QUALITIES = new Set(["default", "mqdefault", "hqdefault", "sddefault", "maxresdefault"]);
const TABS = ["all", "favs"];

const CACHE_PREFIX = "ganesh-ai-v";
export const CACHE_NAME = `${CACHE_PREFIX}3`;

/** CacheStorage is shared by apps on the same origin, regardless of service-worker scope. */
export function isObsoleteShellCache(key) {
  return key !== CACHE_NAME && key.startsWith(CACHE_PREFIX)
    && /^\d+$/.test(key.slice(CACHE_PREFIX.length));
}

export const SHELL_ASSETS = [
  "./index.html",
  "./styles.css",
  "./app.js",
  "./radio-core.js",
  "./songs.js",
  "./favicon.png",
  "./icon-192.png",
  "./icon-512.png",
  "./ganesh-background.webp",
  "./ganesh-background-mobile.webp",
  "./ganesh-logo.webp",
  "./manifest.webmanifest",
];

export function loadYouTubeAPI({
  win = globalThis.window,
  doc = globalThis.document,
  timeoutMs = 15_000,
  setTimeoutFn = setTimeout,
  clearTimeoutFn = clearTimeout,
} = {}) {
  return new Promise((resolve, reject) => {
    if (win.YT && win.YT.Player) {
      resolve(win.YT);
      return;
    }
    const prev = win.onYouTubeIframeAPIReady;
    const script = doc.createElement("script");
    let settled = false;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeoutFn(timer);
      script.onerror = null;
      if (win.onYouTubeIframeAPIReady === onReady) {
        if (prev === undefined) delete win.onYouTubeIframeAPIReady;
        else win.onYouTubeIframeAPIReady = prev;
      }
      if (error) {
        script.remove();
        reject(error);
      } else {
        resolve(win.YT);
      }
    };
    const onReady = () => {
      try {
        if (typeof prev === "function") prev();
      } finally {
        finish();
      }
    };
    // iframe_api may load but never finish loading its widget script. Bound
    // that whole phase, before the separate player-ready deadline can start.
    const timer = setTimeoutFn(() => finish(new Error("YouTube API timed out")), timeoutMs);
    win.onYouTubeIframeAPIReady = onReady;
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = () => finish(new Error("YouTube API failed to load"));
    try {
      doc.head.appendChild(script);
    } catch (error) {
      finish(error);
    }
  });
}

export function isYouTubeId(id) {
  return typeof id === "string" && YOUTUBE_ID.test(id);
}

export function sanitizeCatalog(input) {
  if (!Array.isArray(input)) return [];
  const seen = new Set();
  const songs = [];
  for (const song of input) {
    if (!song || typeof song !== "object") continue;
    if (typeof song.title !== "string" || song.title.trim() === "") continue;
    if (typeof song.artist !== "string" || song.artist.trim() === "") continue;
    const youtubeId = isYouTubeId(song.youtubeId)
      ? song.youtubeId
      : (isYouTubeId(song.id) ? song.id : "");
    const id = isYouTubeId(song.id) ? song.id : youtubeId;
    // Dedupe on the played video too, or one video can sit in the rotation twice.
    if (!id || !youtubeId || seen.has(id) || seen.has(youtubeId)) continue;
    seen.add(id);
    seen.add(youtubeId);
    songs.push({
      id,
      youtubeId,
      title: song.title,
      artist: song.artist,
      album: typeof song.album === "string" ? song.album : "",
    });
  }
  return songs;
}

export function artworkUrl(id, quality = "default") {
  if (!isYouTubeId(id)) return "";
  const safeQuality = ARTWORK_QUALITIES.has(quality) ? quality : "default";
  return `https://i.ytimg.com/vi/${encodeURIComponent(id)}/${safeQuality}.jpg`;
}

export function watchUrl(id) {
  if (!isYouTubeId(id)) return "https://www.youtube.com/";
  const url = new URL("https://www.youtube.com/watch");
  url.searchParams.set("v", id);
  return url.toString();
}

export function parseFavorites(raw, knownIds) {
  let parsed;
  try {
    parsed = JSON.parse(raw ?? "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const known = knownIds ? new Set(knownIds) : null;
  const seen = new Set();
  const ids = [];
  for (const id of parsed) {
    if (!isYouTubeId(id) || seen.has(id)) continue;
    if (known && !known.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

// Re-read shared storage for every edit, including edits before a storage event arrives.
export function createFavorites(knownIds, getStorage = () => window.localStorage) {
  const pending = new Map();
  let current = new Set();

  // Once shared storage reflects an edit, it no longer needs to be replayed.
  function acknowledge(saved, previous) {
    for (const [id, selected] of pending) {
      if (saved.has(id) === selected && previous?.has(id) !== selected) pending.delete(id);
    }
  }

  function sync(save) {
    let storage;
    try {
      storage = getStorage();
      current = new Set(parseFavorites(storage.getItem("ganesh_favs"), knownIds));
      acknowledge(current);
    } catch {
      // Never overwrite a selection we could not read.
      storage = null;
    }
    for (const [id, selected] of pending) {
      if (selected) current.add(id);
      else current.delete(id);
    }
    if (save && storage) {
      try {
        storage.setItem("ganesh_favs", JSON.stringify([...current]));
        pending.clear();
      } catch {
        // Carry unsaved edits forward if a later write succeeds.
      }
    }
    return current;
  }

  return {
    refresh(savedValue, previousValue) {
      // A queued notification may describe an intermediate save. Always render
      // from the latest read, never from that older snapshot.
      if (savedValue !== undefined && pending.size) {
        const previous = new Set(parseFavorites(previousValue, knownIds));
        acknowledge(new Set(parseFavorites(savedValue, knownIds)), previous);
      }
      return sync(false);
    },
    toggle(id) {
      // Apply the action shown to the user even if this tab missed an event.
      pending.set(id, !current.has(id));
      return sync(true);
    },
  };
}

export function parseRepeatMode(value) {
  return value === "all" || value === "one" || value === "off" ? value : "off";
}

export function cycleRepeatMode(mode) {
  if (mode === "off") return "all";
  if (mode === "all") return "one";
  return "off";
}

export function parseVolume(value) {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  if (!Number.isFinite(parsed)) return 100;
  return Math.min(100, Math.max(0, parsed));
}

export function parseMuted(value) {
  return value === "true";
}

export function formatTime(seconds) {
  const safe = Number.isFinite(seconds) ? seconds : 0;
  const whole = Math.max(0, Math.round(safe));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const remainder = whole % 60;
  const paddedSeconds = String(remainder).padStart(2, "0");
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${paddedSeconds}`;
  }
  return `${minutes}:${paddedSeconds}`;
}

export function msUntilNextMinute(date) {
  const ms = (60 - date.getSeconds()) * 1000 - date.getMilliseconds();
  return ms > 0 ? ms : 60_000;
}

export function arrangeQueue(songs, { shuffle = false, currentId = null, random = Math.random } = {}) {
  const order = songs.map((_, songIndex) => songIndex);
  if (!shuffle) {
    if (currentId == null) return { order, index: 0 };
    const found = songs.findIndex((song) => song.id === currentId);
    return { order, index: found >= 0 ? found : 0 };
  }

  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const swap = order[i];
    order[i] = order[j];
    order[j] = swap;
  }

  if (currentId != null) {
    const at = order.findIndex((songIndex) => songs[songIndex]?.id === currentId);
    if (at > 0) {
      const [item] = order.splice(at, 1);
      order.unshift(item);
    }
  }
  return { order, index: 0 };
}

export function filterQueue(songs, order, { query = "", tab = "all", favoriteIds = [] } = {}) {
  const favorites = favoriteIds instanceof Set ? favoriteIds : new Set(favoriteIds);
  const needle = String(query).trim().normalize("NFKC").toLowerCase();
  return order.filter((songIndex) => {
    const song = songs[songIndex];
    if (!song) return false;
    if (tab === "favs" && !favorites.has(song.id)) return false;
    if (!needle) return true;
    return [song.title, song.artist, song.album].some((part) => String(part || "").normalize("NFKC").toLowerCase().includes(needle));
  });
}

export function endedAction({ repeatMode, index, length }) {
  if (length <= 0) return "stop";
  if (repeatMode === "one") return "restart";
  if (repeatMode === "off" && index >= length - 1) return "stop";
  return "next";
}

export function previousAction({ currentTime, index, length, threshold = 3 }) {
  if (length <= 0) return { type: "restart", index: 0 };
  if (Number(currentTime) > threshold) return { type: "restart", index };
  return { type: "previous", index: (index - 1 + length) % length };
}

export function playbackErrorDecision({ consecutiveErrors, queueLength, repeatMode, index }) {
  if (queueLength <= 0 || consecutiveErrors >= queueLength) return "stop";
  // Mirrors endedAction (which reports "stop"): with repeat off, skipping past the last track ends the playlist
  // instead of wrapping back to track 1.
  if (repeatMode === "off" && Number.isInteger(index) && index >= queueLength - 1) return "end";
  return "skip";
}

export function playerReadyPlan({ createdVideoId, currentVideoId, userStarted, superseded = false }) {
  // The ready timeout already rejected this attempt and removed its iframe.
  if (superseded) return { action: "ignore" };
  if (!currentVideoId || createdVideoId === currentVideoId) return { action: "stay" };
  return { action: userStarted ? "load" : "cue", videoId: currentVideoId };
}

export function moveTab(current, key) {
  const index = Math.max(0, TABS.indexOf(current));
  if (key === "Home") return TABS[0];
  if (key === "End") return TABS[TABS.length - 1];
  if (key === "ArrowRight") return TABS[(index + 1) % TABS.length];
  if (key === "ArrowLeft") return TABS[(index - 1 + TABS.length) % TABS.length];
  return TABS[index];
}

export function shortcutAction({
  key,
  tagName = "",
  role = "",
  modalOpen = false,
  editable = false,
  modifier = false,
  repeat = false,
}) {
  // Ctrl/Cmd/Alt combos belong to the browser (Cmd+F find, Ctrl+R reload, Cmd+S save).
  // Auto-repeat would toggle play, skip through the queue, and stack bell oscillators.
  // Keyboard handling uses shortcutKeyResult, which still prevents the default
  // (page scrolling) for a repeated shortcut; this function reports no action.
  if (modifier || repeat) return null;
  const tag = String(tagName).toLowerCase();
  const widget = String(role).toLowerCase();
  if (editable) return null;
  if (tag === "input" || tag === "textarea" || tag === "select") return null;
  if (widget === "slider") return null;
  if (modalOpen && key !== "?") return null;
  if ((tag === "button" || tag === "a" || widget === "button") && (key === " " || key === "Enter")) {
    return null;
  }
  if (widget === "tab" && (key === "ArrowLeft" || key === "ArrowRight" || key === "Home" || key === "End")) {
    return { type: "tab", key, preventDefault: true };
  }

  switch (key) {
    case " ":
      return { type: "toggle-play", preventDefault: true };
    case "ArrowRight":
      return { type: "next", preventDefault: true };
    case "ArrowLeft":
      return { type: "prev", preventDefault: true };
    case "m":
    case "M":
      return { type: "mute" };
    case "r":
    case "R":
      return { type: "repeat" };
    case "s":
    case "S":
      return { type: "shuffle" };
    case "f":
    case "F":
      return { type: "favorite" };
    case "b":
    case "B":
      return { type: "bell" };
    case "k":
    case "K":
      return { type: "shankh" };
    case "?":
      return { type: "help", preventDefault: true };
    default:
      return null;
  }
}

/**
 * Keyboard-event decision. Same as shortcutAction, except that an auto-repeat of
 * a shortcut the app handles comes back as "suppress-repeat": the action must
 * not run again, but the key's default (Space or arrow keys scrolling the page)
 * must still be prevented. Unhandled keys, browser combos and editable fields
 * still return null.
 */
export function shortcutKeyResult(options) {
  const action = shortcutAction({ ...options, repeat: false });
  if (action && options.repeat) return { type: "suppress-repeat" };
  return action;
}

/**
 * Decide how the service worker should treat a request.
 * Cross-origin media (YouTube, thumbnails, googlevideo, ggpht) must not be intercepted.
 */
export function classifyFetch({ requestUrl, method, pageOrigin }) {
  let url;
  try {
    url = new URL(requestUrl);
  } catch {
    return "bypass";
  }
  if (method !== "GET") return "bypass";
  if (url.protocol !== "https:" && url.protocol !== "http:") return "bypass";
  if (url.origin !== pageOrigin) return "bypass";
  if (/\.(?:png|webp|jpe?g|gif|svg|ico)$/i.test(url.pathname)) return "cache-first";
  return "network-first";
}

/**
 * Show a short status message, cancelling any hide timers from an earlier toast
 * so a newer message is not hidden by the previous one.
 */
export function createToast(element, {
  setTimeoutFn = setTimeout,
  clearTimeoutFn = clearTimeout,
  raf = (callback) => requestAnimationFrame(callback),
  hideDelay = 280,
  defaultDuration = 2600,
} = {}) {
  let hideClassTimer = 0;
  let hiddenTimer = 0;

  function show(message, duration = defaultDuration) {
    if (!element) return;
    element.hidden = false;
    element.textContent = message;
    raf(() => {
      element.classList.add("show");
    });
    clearTimeoutFn(hideClassTimer);
    clearTimeoutFn(hiddenTimer);
    hideClassTimer = setTimeoutFn(() => {
      element.classList.remove("show");
      hiddenTimer = setTimeoutFn(() => {
        element.hidden = true;
      }, hideDelay);
    }, duration);
  }

  return { show };
}
