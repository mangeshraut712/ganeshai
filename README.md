# GaneshAI · गणेशोत्सव Radio

> A little mandap on the internet: Marathi festival nostalgia, dhol-tasha energy, and one beautifully simple radio screen.

<p align="center">
  <a href="https://mangeshraut712.github.io/ganeshai/"><img src="https://img.shields.io/badge/Live%20experience-GitHub%20Pages-c2410c?style=for-the-badge&logo=githubpages&logoColor=white" alt="Open the live GaneshAI experience" /></a>
  <a href="https://github.com/mangeshraut712/ganeshai"><img src="https://img.shields.io/badge/GitHub-ganeshai-171717?style=for-the-badge&logo=github&logoColor=white" alt="View GaneshAI on GitHub" /></a>
  <img src="https://img.shields.io/badge/Static-web%20%2B%20_site%20build-f59e0b?style=for-the-badge" alt="Static web project with _site build" />
</p>

<p align="center">
  <a href="https://mangeshraut712.github.io/ganeshai/">Open the live experience</a> ·
  <a href="https://github.com/mangeshraut712/ganeshai">View the source</a> ·
  <a href="https://github.com/mangeshraut712">Follow Mangesh Raut</a>
</p>

Choose a track and try the playback controls. The listening interface and its build process are separate entry points.

[Player](app.js) · [Build script](scripts/build.mjs) · [Release notes](CHANGELOG.md)

## Home preview

<p align="center">
  <img src="docs/home-preview.png" alt="GaneshAI desktop home screen with Ganesh festival artwork and liquid-glass music player" width="100%" />
</p>

<p align="center"><em>Ganeshotsav Radio — a little mandap on the internet.</em></p>

<details>
  <summary><strong>View the mobile composition</strong></summary>
  <br />
  <p align="center">
    <img src="docs/home-preview-mobile.png" alt="GaneshAI mobile home screen with a spacious liquid-glass music player" width="320" />
  </p>
</details>

## Screenshots

Framed captures of the live app (current UI).

<div align="center">

<img src="docs/screenshots/01-home.webp" alt="GaneshAI home screen: Ganesh Mahotsav title and liquid-glass player on Ya Re Ya" width="720" />

<img src="docs/screenshots/02-queue.webp" alt="GaneshAI mandap queue open with the 30-song festival playlist" width="720" />

<img src="docs/screenshots/03-shortcuts.webp" alt="GaneshAI keyboard shortcuts overlay on the radio screen" width="720" />

<img src="docs/screenshots/04-search.webp" alt="GaneshAI playlist search showing matching festival tracks" width="720" />

</div>

## The story

Ganesh Chaturthi is remembered through small, familiar details: the first drumbeat from the next lane, aarti beginning at home, marigold strings over a neighbourhood entrance, and the song everyone knows before the chorus arrives.

Ganeshotsav Radio turns that feeling into a single-screen web experience. It brings together a warm Ganesh festival illustration, a Devanagari title, a compact liquid-glass player, and a hand-curated queue of Marathi aartis, bhajans, and procession songs. The goal is deliberately modest: open one page, press play, and feel instantly at home.

This 2026 edition is a static, browser-first project built for the web rather than a full music platform. YouTube supplies the playback, while the page supplies the atmosphere, controls, and memory. The “AI” in **GaneshAI** is a playful identity for a modern, always-on experience; this repository does not pretend to be an AI-generated music service.

## Why GaneshAI

The name keeps the heart of the festival in the first word and gives the project a contemporary edge in the second. It is memorable, searchable, and honest about the product: a thoughtful digital experience around Ganeshotsav, with the music source left visible and the interface doing the storytelling.

## What is included

- Full-viewport Ganeshotsav artwork with dark readability overlays and restrained festive motion.
- Favorites saved in this browser update across open tabs. If storage is unavailable, changes stay in the current tab until saved or confirmed by a fresh read. When tabs make conflicting changes before either observes the other, an unsaved local choice takes priority in that tab.
- A focused Marathi hero title: `गणेश महोत्सव`.
- A liquid-glass music card with cover art, progress scrubbing, play/pause, previous/next, shuffle, mute, and playlist controls.
- A hidden-by-default “mandap queue” with 30 Ganesh festival tracks.
- `Ya Re Ya` as the intentional opening track; shuffle is always a user action.
- Responsive layouts tested at desktop and narrow mobile widths, including 320 px. On phones, the Volume slider sits below the playback buttons so you can raise a saved zero level without rotating the screen.
- Spotify and YouTube Music entry points for continuing the listening session on the original platforms.
- GitHub-linked creator credit for [Mangesh Raut](https://github.com/mangeshraut712).

## Listen

The in-page queue uses YouTube video IDs and metadata. The first song is **Ya Re Ya**, followed by a blend of dhol-tasha cuts, Marathi classics, aartis, and devotional staples.

- [Open the provided Spotify Ganpati Marathi songs playlist](https://open.spotify.com/playlist/1callCuTKdffC9PTur9f3S)
- [Open the provided YouTube festival radio](https://www.youtube.com/watch?v=HUxGk5gPggg&list=RDHUxGk5gPggg&start_radio=1)

No audio files are hosted in this repository. Playback remains on YouTube through the official [YouTube IFrame Player API](https://developers.google.com/youtube/iframe_api_reference), and the source buttons link back to the listening platforms.

If the browser blocks playback, press Play again to retry the same track. During buffering, the system Pause control stops the pending playback and Play leaves it running.

## 2026 project history

### 9 August 2026 — The idea takes shape

The project started as a Ganesh festival adaptation of the minimal, nostalgia-led radio sites that inspired the visual direction. The first pass established the full-screen composition, local Ganesh artwork, Marathi festival copy, fixed edge metadata, and a compact floating player.

### 9 August 2026 — The experience becomes Ganesh-specific

The generic visual language was replaced with a Ganeshotsav palette, mandap lighting, devotional copy, Ganesh logo/favicon assets, and a Marathi-first track queue. The layout was tuned around the supplied desktop and mobile references instead of a long scrolling music dashboard.

### 10 August 2026 — Public 2026 release

The release locked `Ya Re Ya` as the opener, expanded the queue to 25 curated festival songs, corrected the Spotify and YouTube Music brand treatments, added the Mangesh Raut GitHub credit, and first published the site (later moved to GitHub Pages). The repository was then rebranded as `ganeshai` with focused GitHub topics, a release README, and visual home previews.

### 10 August 2026 — Alignment and thirty-track listening run

The player control rail was rebuilt around a three-column primary-action grid so the play button shares a true centerline on desktop and mobile. The queue now continues with five additional non-duplicate singles—`Maza Bappa Aala`, `Bappa`, `Gajanana`, `Ganapati Tu Sarvashreshth`, and `Ganpati Tu Gunapati Tu`—for a 30-track run. Every source was then checked through the real YouTube player; non-embeddable videos were replaced with playable festival singles. Buffering now has an explicit loading state, while repeated YouTube errors are guarded so a single failed embed cannot skip twice.

## How it works

1. `index.html` defines the semantic page shell, player controls, source links, queue disclosure, and metadata.
2. `styles.css` provides the full-viewport composition, liquid-glass surfaces, responsive layout, focus states, and reduced-motion behavior.
3. `songs.js` contains the curated track metadata and YouTube video IDs.
4. `app.js` loads the official YouTube IFrame API, maps its state into the custom player, and manages progress, queue selection, shuffle, keyboard controls, and playback errors.
5. The site is served as static files from GitHub Pages after a copy-to-`_site` build (`npm run build`). There is no application server, database, bundler, or local audio storage.

The player reports whether the song list is missing or contains no usable entries. Retry reloads the page once without starting playback. If the error persists, check that the deployed `songs.js` defines `window.GANESH_SONGS` with valid entries.

## Run locally

Use any local HTTP server. Python is enough:

```bash
python3 -m http.server 8080
```

Then open [http://127.0.0.1:8080](http://127.0.0.1:8080).

Opening `index.html` directly with a `file://` URL is not recommended because browser security rules can prevent the YouTube iframe API from initializing correctly.

## Project map

| Path | Purpose |
| --- | --- |
| `index.html` | Semantic page shell, metadata, source links, player, and queue markup |
| `styles.css` | Festival visual system, responsive rules, glass player, and accessibility states |
| `app.js` | YouTube API integration and player interaction logic |
| `songs.js` | 30-track Ganeshotsav queue and YouTube metadata |
| `package.json` | Lint/test/build scripts (static `_site` copy; no runtime dependencies) |
| `scripts/build.mjs` | Copies the curated runtime set into `_site` for Pages |
| `radio-core.js`, `sw.js`, `test/` | Shared radio helpers, service worker, and unit tests |
| `ganesh-background.webp` | Optimized full-bleed Ganesh festival background used by the live page |
| `ganesh-background-mobile.webp` | Portrait crop optimized for narrow screens without changing the composition |
| `ganesh-logo.webp` | Lightweight initial player artwork before the first YouTube thumbnail loads |
| `favicon.png`, `icon-192.png`, `icon-512.png` | Properly sized browser, touch, and install icons |
| `ganesh background.png`, `ganesh logo.png` | Original high-resolution source artwork retained for future exports |
| `docs/superpowers/` | Design brief and implementation history for the 2026 build |
| `CHANGELOG.md` | Release-level project history |
| `docs/home-preview.png` | Desktop README preview captured from the verified home screen |
| `docs/home-preview-mobile.png` | Mobile README preview captured at 390 px |

## Curate the queue

Add or edit a track in `songs.js`:

```js
{
  id: "VIDEO_ID",
  youtubeId: "VIDEO_ID",
  title: "Song title",
  artist: "Artist",
  album: "Optional album or film",
}
```

Cover art is loaded from the corresponding YouTube thumbnail, at the size each surface needs
(`default.jpg` for the player cover, `mqdefault.jpg` in the queue, `hqdefault.jpg` and
`maxresdefault.jpg` for the lock-screen media session):

```text
https://i.ytimg.com/vi/{VIDEO_ID}/{default|mqdefault|hqdefault|maxresdefault}.jpg
```

Keep the first entry as the desired opening track. Shuffle is handled in the UI and does not change the curated order in `songs.js`.

## Deploy

GitHub Pages runs `npm run check` (lint, unit tests, and `npm run build`), then publishes the `_site` directory from `main` (workflow: `.github/workflows/pages.yml`). Do not point Pages at the repository root; the build omits multi-megabyte source PNGs that are kept only for future exports.

The live site is [https://mangeshraut712.github.io/ganeshai/](https://mangeshraut712.github.io/ganeshai/).

## Verification

The 2026 release was checked with:

```bash
npm run check
```

That runs the syntax lint, the playback and security unit tests, and the static site build.

The page was also opened through a local HTTP server and checked in a real browser at 1440×900, 390×844, and 320×844. The page had no horizontal overflow, the play button shared the control rail centerline, the opener was `Ya Re Ya`, and all 30 queue transitions matched their expected YouTube IDs before wrapping back to the opener.

To check focus in Safari, click Keyboard Shortcuts and press Escape. The shortcuts button should regain focus. Repeat with the Close button. Then focus Show playlist and press `?`. Closing the dialog should return focus to Show playlist.

To check keyboard playback, focus Play and hold Enter. Playback should toggle once until you release the key. Then open the playlist, focus a different song and press S. Focus should follow that song through shuffle so Enter still selects it. Pressing S from the Shuffle button should leave focus there.

The production smoke check confirms the GitHub Pages URL returns HTTP 200.

## Design notes and credits

The visual direction is inspired by the minimal reskinned-radio format of [saloon.wtf](https://saloon.wtf), [Nostalgia Hits](https://nostalgiahits.in/), and [Vadodara Garba](https://garba.jdhruv.workers.dev/). This project uses its own Ganesh-specific artwork, copy, layout decisions, and playlist metadata.

- Product and implementation: [Mangesh Raut](https://github.com/mangeshraut712)
- Playback platform: [YouTube](https://www.youtube.com/)
- External listening: [Spotify](https://open.spotify.com/) and [YouTube Music](https://music.youtube.com/)
- Festival message: **गणपती बाप्पा मोरया!**

Music, platform marks, and linked artwork remain subject to their respective owners and platform terms. This repository does not redistribute the songs.

## License

No open-source license has been declared for this project yet. The repository is public for transparency and demonstration; please do not redistribute the artwork or linked music without the appropriate rights.

[Repository guide](REPOSITORY_GUIDE.md) · [Contributing](CONTRIBUTING.md) · [Agent instructions](AGENTS.md)
