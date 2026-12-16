# YTubeR Desktop — Design

Date: 2026-12-16
Status: draft for approval
Local folder: `G:\YTubeR_Desktop`
Target repo: `TheIOIhub/YTubeR-Desktop` (public, GPL-3.0 — same as Android YTubeR)

## Intent and why

A Windows desktop app for watching YouTube without ads, in the spirit of the
existing Android app in `G:\YTubeR` (YTubeR, a LibreTube fork, GPL-3.0).
The owner wants a YouTube-like interface, low resource use, and a GitHub
repo for the project.

Key mechanism learned from the Android app: "no ads" is achieved by *not*
playing youtube.com pages/embeds. The Android app extracts direct media
streams and plays them in its own player (ExoPlayer), so ads never exist in
the data path. The desktop app must do the same: fetch stream URLs from an
extraction backend and play them in its own player.

## Important finding: extraction backend differs on desktop

The current Android code (`NewPipeMediaServiceRepository`) uses the Java
NewPipe extractor locally (`YoutubeStreamExtractor` + PoToken) and maps the
result into Piped-shaped models (`Streams`, `PipedStream`, `StreamItem`, …).
Java/Android code cannot run in a Go desktop app.

Therefore the desktop data layer does **not** reuse Android extraction code.
It reuses the *API contract* — the `MediaServiceRepository` surface
(trending, streams, comments, search + suggestions, channel + tabs,
playlist) and the Piped-shaped models — implemented against the **Piped
REST API** served by a public/custom Piped instance, proxied through the Go
backend. Instance selection (preset + custom URL) mirrors Android settings.

**Spike 0 (blocking, before UI work):** prove *actual playback*, not just
HTTP 200 — a minimal Wails + Shaka/WebView2 harness must play a regular
video (adaptive ≥720p preferred; a playable progressive stream counts as a
flagged degraded pass) and one Short. Must-pass endpoints: `streams`,
`trending`, `search`, `comments`, basic `playlist`. Degrade gracefully:
`suggestions`, channel tabs. Public Piped instances are known to be
unstable (e.g. the Android default `pipedapi.kavin.rocks` returned 502 on
`/trending` when checked during design review), so the shipped default
instance is whichever instance passes the spike, not a hard-coded name.

**Approved fallback order if no Piped instance passes (owner decision,
2026-12-16):** (1) Go media proxy over the same Piped backend (fixes
CORS/codec/header issues, stays a single binary); (2) an Invidious API
adapter behind the same `PipedClient`-shaped interface; (3) stop and
report to the owner. A bundled yt-dlp sidecar is *not* pre-approved
(size/antivirus-flag risk) and needs a separate owner decision.

## Goals (MVP, v0.1)

- Windows desktop app, dark YouTube-like design: top bar (logo, search,
  settings), left sidebar, Home video grid, Watch page, Shorts, Channel
  page, Search results, Subscriptions (local), History (local), Settings.
- Playback without ads: own HTML5 player in WebView2; DASH via
  shaka-player, HLS via shaka-player/hls.js, progressive MP4 fallback;
  quality/stream selection from the `streams` response; autoplay-next from
  `relatedStreams`; comments under the player.
- Shorts: vertical snap-scroll feed, one video playing, pause off-screen,
  like/dislike/subscribe actions — data from shorts-capable items
  (spike decides the exact source; Android's Innertube reel fetcher is not
  portable, so MVP uses a simpler aggregation).
- Local-first personal data (no account): local subscriptions, watch
  history, search history suggestions — persisted by the Go backend.
- Subscriptions page is an aggregated latest-videos feed (YouTube-like):
  the Go backend fans out one channel call per local subscription, merges
  and sorts by date, tolerates partial failures, and caches/throttles
  refreshes.
- Minimal Playlist page in MVP: video grid + Watch autoplay-next follows
  playlist order while a playlist context is active.
- UI language: English by default, Ukrainian as a Settings switch, with a
  string dictionary (i18n) from day one. Trending region: US by default,
  UA selectable in Settings (with UA-localized search-backed categories
  mirroring Android).
- SponsorBlock segment skipping (optional, on by default for the `sponsor`
  category; categories configurable in Settings), fetched from
  `https://sponsor.ajay.app/api/skipSegments/{videoId}` like Android.
- Settings: Piped instance (static shipped preset list, maintained per
  release + custom URL), SponsorBlock toggle/categories, autoplay toggle,
  start page, UI language (EN/UA), trending region (US/UA).
  Fallback contract: automatic per-request retry to the next preset only
  for fresh (first-page) requests; sticky within a session once a
  `nextpage` token exists (tokens are instance-bound); an explicitly
  chosen custom instance is never auto-overridden — show the error.
- Small footprint: single Wails binary + system WebView2 (bootstrapper
  embedded, ~150 KB extra per Wails docs). No bundled Chromium.
- GitHub repo `TheIOIhub/YTubeR-Desktop`, GPL-3.0, README in the style of
  the Android repo, GitHub Actions workflow building the Windows binary
  on tag/release.

## Non-goals (MVP)

- Google/Piped account login and sync (Android has Piped auth + LibreTube
  sync server; desktop MVP is account-free — locked by owner decision).
  "Android TV-style authorisation" (show a code, confirm in a browser
  under a Google account, pull real subscriptions/history/likes) is a
  post-MVP item: a separate feasibility spike after v0.1, mirroring the
  Android roadmap which defers it the same way. It is not implemented
  anywhere in the Android codebase yet.
- Downloads, background/mini-player playback, live-chat.
- Android feature parity beyond the listed screens (no subscription
  groups, no playlist editing, no DeArrow/RYD in MVP — possible later,
  both are simple extra fetches).
- macOS/Linux builds (Wails makes them possible later; Windows first).
- Self-hosting a Piped instance.

## Anti-goals / failure conditions

- Embedding youtube.com in a WebView with ad-blocking scripts: fragile,
  ads/blocking return, not the product. Rejected.
- Electron-sized footprint: rejected by the owner's requirement
  (fast, low RAM).
- Hard-coding one Piped instance with no fallback: rejected; instances die.

## Constraints

- Windows 10/11; WebView2 Runtime assumed present (ships with Windows 11;
  embedded bootstrapper covers machines without it).
- Dev machine (`G:\YTubeR_Desktop`) currently has Node 26/npm, gh
  (logged in as TheIOIhub), git, JDK 17 — but **no Go and no Wails CLI**.
  Setup step: install Go (e.g. `winget install GoLang.Go`), install Wails
  v2 CLI, verify with `wails doctor`. Rust/dotnet intentionally avoided.
- Public Piped instance availability is outside our control (see Spike 0).
- Not affiliated with YouTube/Google; include the same disclaimer style as
  the Android README. License GPL-3.0 to match the Android project family.
- API design details (exact Piped endpoints/fields, shaka-player version,
  React router choice) must be verified against current docs (Context7)
  during the plan/implementation phase, not from memory.

## Approaches considered

| Approach | Footprint | Trade-off | Verdict |
|---|---|---|---|
| Electron + React + Piped | ~100+ MB installer, Chromium RAM | Fastest familiar web dev; Node already installed | Rejected: owner priority is speed/low RAM |
| Tauri 2 + React + Piped | few MB, system WebView2 | Needs Rust toolchain (absent); otherwise same class as Wails | Viable, not chosen |
| **Wails v2 (Go) + React/TS + Piped** | single binary + system WebView2 | Go simpler/faster to build than Rust; smaller ecosystem than Tauri; v2 is the stable line (v3 alpha) | **Chosen by owner** |
| Flutter Desktop + media_kit (libmpv) | native UI, GPU video, tens of MB | Best playback efficiency; heaviest dev setup (Flutter SDK + VS C++ workload); all UI in Dart widgets | Viable, not chosen |
| WPF/WinUI or Qt/QML native | lightest native | Slowest to build a rich YouTube-like UI; no dotnet locally; Qt packaging/licensing friction | Rejected for MVP |
| WebView over youtube.com + adblock scripts | tiny | Ads/blocking dependent on script arms race | Rejected: breaks the core promise |

## Architecture

```
┌──────────────────────────── WebView2 (React + TS) ───────────────────────────┐
│ UI: TopBar / Sidebar / Home grid / Search / Watch / Shorts / Channel /       │
│     Subscriptions / History / Settings                                       │
│ Player: <video> + shaka-player (DASH/HLS), SponsorBlock skip on timeupdate   │
└───────────────▲──────────────────────────────────────────────┬───────────────┘
     Wails bindings (typed Go methods)                HTTPS (media files only)
┌───────────────┴──────────────────────────────────────────────▼───────────────┐
│ Go backend (Wails app)                                                       │
│  • PipedClient: proxy to selected instance (trending/streams/comments/       │
│    search/suggestions/channel/playlist), timeout + preset fallback           │
│  • SponsorBlock client (skipSegments)                                        │
│  • Store: settings, subscriptions, history in %APPDATA%\YTubeR\store.json    │
│    (single JSON file for MVP; no SQLite dependency)                          │
└──────────────────────────────────────────────────────────────────────────────┘
```

Decisions already made (owner-approved above): Wails v2 + React/TypeScript
frontend; Go backend owns network proxying and persistence (avoids CORS
limits in WebView2, centralizes instance fallback); frontend owns only UI
and playback. Media streams are fetched by the WebView2 player directly
from instance CDN URLs (no Go media proxying in MVP — if an instance
requires auth headers for media, that becomes a spike-0 finding to solve).

Frontend routing/state details (router library vs simple state router,
server-state caching) are left to the builder within the plan phase.

## UI sketch (desktop, dark theme default)

```
┌────────────────────────────────────────────────────────────────────────┐
│ ☰  ▶ YTubeR        [      Пошук___________🔍 ]              ⚙  👤    │
├──────────┬─────────────────────────────────────────────────────────────┤
│ 🏠 Home  │ [All][Music][Gaming][Live]… category chips                  │
│ ⚡Shorts │ ┌─────────┐ ┌─────────┐ ┌─────────┐ ┌─────────┐            │
│ 📺Subs   │ │ thumb   │ │ thumb   │ │ thumb   │ │ thumb   │  home grid │
│ 🕘Hist.  │ │ title   │ │ title   │ │ title   │ │ title   │            │
│          │ │ ch · views · time   │ responsive 3–4 columns              │
└──────────┴─────────────────────────────────────────────────────────────┘
Watch:   player (2/3 width) │ Up next list (right)
         title, channel+Subscribe, like/dislike/share, description,
         comments below — like youtube.com/watch
Shorts:  full-height snap-scroll vertical player, actions right side
```

## Data mapping from Android (concept reuse, no Kotlin code copied)

- `MediaServiceRepository` methods → Go `PipedClient` methods with the same
  shapes: `getTrending(region, category)`, `getStreams(id)`,
  `getComments(id)` + next page, `getSearchResults(q, filter)` + next page,
  `getSuggestions(q)`, `getChannel(id)` + next page/tabs, `getPlaylist(id)`.
- Models from `api/obj`: `Streams` (title, uploader, hls, dash,
  audioStreams, videoStreams, relatedStreams, subtitles, chapters),
  `StreamItem`, `SearchResult`, `Channel`, `Comment`, `PipedStream`.
- SponsorBlock: `GET sponsor.ajay.app/api/skipSegments/{videoId}?category=…`
  (same as Android `ExternalApi.getSegments`).

## Delivery steps (outline; detailed plan after approval)

1. Spike 0: live Piped instance verification (streams/playability).
2. Repo: `gh repo create TheIOIhub/YTubeR-Desktop` (public, GPL-3.0),
   `git init` in `G:\YTubeR_Desktop`, README + LICENSE, `.gitignore`.
3. Toolchain: install Go + Wails v2 CLI; `wails doctor` clean.
4. Scaffold Wails v2 react-ts app; CI workflow (windows) building the
   `.exe` on push/tag.
5. Go backend: PipedClient + Store + bindings; unit tests for client
   parsing/fallback with fixtures from Spike 0.
6. Frontend: layout/theme, Home, Search, Watch+player, Comments, Channel,
   Shorts, Subscriptions feed, History, Playlist, Settings (instance,
   SponsorBlock, autoplay, language EN/UA, region US/UA).
7. SponsorBlock skipping; polish (keyboard shortcuts: `/` focus search,
   arrows seek, `m` mute, `f` fullscreen — final list in plan).
8. Verify on this machine: `wails dev`, build release exe, manual smoke
   test (home loads, video plays without ads, shorts paginate, restart
   keeps subscriptions/history). Then tag v0.1.0 + GitHub Release.

## Decisions from builder check (owner, 2026-12-16)

Resolved after an independent builder-check review of this document:

1. Spike 0 pass bar = real playback in a minimal Wails + Shaka harness
   (regular video + one Short); fallback order if Piped fails everywhere:
   Go media proxy → Invidious adapter → stop and report. No yt-dlp sidecar
   without a separate approval.
2. v0.1 is account-free (locked). Android TV-style authorisation is a
   post-MVP feasibility spike, same staging as the Android roadmap.
3. Shipped default instance = whichever passes Spike 0 (the Android
   default returned 502 on `/trending` when checked). Static preset list
   shipped per release; fallback contract as in Goals above.
4. Subscriptions page = aggregated latest-videos feed fanned out by the
   Go backend over local subscriptions.
5. UI language English by default with Ukrainian switch in Settings
   (string dictionary from day one); trending region US by default, UA
   selectable in Settings.
6. Minimal Playlist page included in MVP; Watch autoplay-next follows
   playlist order in playlist context.

## Still open (non-blocking, builder's call during planning)

- Repo name/visibility assumed `TheIOIhub/YTubeR-Desktop`, public,
  GPL-3.0 (matches the Android repo). Correct me if you want it private
  or named differently — this only affects the `gh repo create` command.
- Router/state libraries on the frontend (verify via Context7 docs during
  planning; keep dependencies minimal for startup speed).
