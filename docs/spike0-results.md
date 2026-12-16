# Spike 0 Results — Piped/Invidious playback gate

Date: 2026-12-16
Method: `scripts/probe_piped.ps1` (15 official Piped instances), then
targeted probes, then a minimal Shaka harness in Chromium (Edge/WebView2
engine 159) driven via CDP in real time (virtual-time headless results were
discarded as clock artifacts).

## Piped: FAIL for current content

Of the 15 official public instances (`pipedapi.kavin.rocks`, leptons,
nosebs, kavin-libre, privacy.com.de, adminforge, piped.yt, drgns, owo.si,
ducks.party, codespace.cz, reallyaweso.me, private.coffee, darkness,
orangenet): most are dead (DNS/timeout/502/410/TLS). Two returned
`/trending` 200 (`pipedapi.ducks.party`, `api.piped.private.coffee`) but
`/streams/{id}` returned HTTP 500 for every current trending/search video
tested (5 trending + 8 search items). A cached classic (`dQw4w9WgXcQ`)
returned 200 with `dash=null`, `hls=null`, no adaptive streams — only a
360p progressive stream. Verdict: public Piped extraction is effectively
dead for current content in this environment; Piped presets are kept only
as metadata-capable fallbacks, not the default playback backend.

## Invidious fallback (approved fallback #2): PASS

The official instance list (`api.invidious.io/instances.json`) currently
marks exactly one API-enabled instance: `https://yt.chocolatemoo53.com`.
(nerdvpn, nadeko, privacyredirect, yewtu.be, private.coffee-Invidious,
datura, jing, 0011 were probed and failed: 403/502/DNS.)

Working endpoints verified: `/api/v1/trending`, `/api/v1/search`
(video/channel/playlist types), `/api/v1/videos/{id}` (dashUrl, hlsUrl,
27 adaptiveFormats, captions, recommendedVideos), `/api/v1/comments/{id}`,
`/api/v1/channels/{id}` (`latestVideos`, `subCount`), `/api/v1/playlists/{id}`.
Fixtures saved to `testdata/trending.json`, `search.json`, `streams.json`,
`comments.json`, `channel.json`, `playlist.json` (Invidious shapes).

## Playback evidence (Shaka in Chromium, real-time CDP)

- Direct `dashUrl`/`hlsUrl` from the browser: FAIL (`Shaka Error 1002`
  network on segment fetch). Root cause: googlevideo segment responses
  carry **no `Access-Control-Allow-Origin` header**, so a browser player
  cannot fetch them cross-origin. (Manifests themselves have CORS `*`.)
- Through the Go media proxy (approved fallback #1, implemented in
  `mediaproxy.go`): `dash-proxy` load of `dQw4w9WgXcQ` → variants
  [144p..2160p], `readyState=4`, playback time advancing. **PASS.**
- Short `Y8IJi7iP5vk` (24s, "Last To Fall Wins") via `dash-proxy` →
  variants up to 1920p, playing at 608x1080 vertical. **PASS.**
- Generated-MPD path was not needed once the proxied instance manifest
  worked; Invidious `adaptiveFormats` use `init`/`index` range **strings**
  (`"0-738"`), `size` (`"256x144"`), `type` with embedded codecs — the
  Task 6 generator must parse those when normalizing to the shared model.

## Decisions carried into implementation

1. Default backend = Invidious preset `https://yt.chocolatemoo53.com`
   (single API-enabled public instance today; user-extensible in Settings).
   Backend type (piped/invidious) becomes a Settings field; the Go client
   normalizes both APIs into the shared models from the spec.
2. All media goes through the Go localhost proxy (`mediaproxy.go`):
   `/manifest?u=` rewrites DASH BaseURLs, `/media?u=` forwards Range.
   Stream URLs returned to the frontend are proxy URLs or proxied
   manifest URLs — never raw googlevideo URLs.
3. HLS (livestreams): direct HLS failed the same CORS way. Task 3/8 must
   add an HLS playlist rewrite endpoint to the proxy (rewrite URI lines
   and segment URLs) before claiming livestream support.
4. Player strategy order: proxied instance DASH manifest → locally
   generated MPD (proxied BaseURLs) → proxied HLS → progressive proxy URL.
