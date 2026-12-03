# מתי לצאת לאוטובוס · קרית אתא

A Hebrew (RTL) web app for Egged buses in Kiryat Ata: it shows **when to leave home** for your stop, where every bus is
**right now** (Ministry of Transport real-time data), and a live board for your stop. It's a static site with no build step
and no backend apart from one small Cloudflare Worker.

- **Live site:** https://gilmilberg1.github.io/kiryat-ata-bus-concept/ (GitHub Pages, served from `main`)
- **Live-data relay:** https://bus-relay.gilmilberg1.workers.dev/ (Cloudflare Worker, source in `worker/worker.js`)
- **Current status, open decisions and next steps:** see [`HANDOFF.md`](HANDOFF.md)

## Files

| File | What it is |
|---|---|
| `index.html` | Page skeleton: splash card, top bar, settings popover, map FABs, bottom sheet / side panel, panel edge/tab. Loads `data.js?v=N`, `main.js?v=N`, `styles.css?v=N`. |
| `main.js` | The entire app (~1600 lines, one IIFE, vanilla JS). The sections are marked with `// ---------- … ----------` comments. |
| `styles.css` | All styles. CSS variables are on `:root` (`--ink`, `--muted`, `--line`, `--panel-w`, `--sheet-h`, `--ui`). |
| `data.js` | `window.KA_DATA`: timetable + stops + shapes for each line/direction (from the MoT GTFS, generated on 2026-11-29). **The generator script is not in this repo** (see HANDOFF). |
| `worker/worker.js` | Cloudflare Worker: a CORS relay in front of `curlbus.app` (MoT SIRI real-time). `GET /?stops=a,b,c` (max 8). Each stop is cached for 5 s at the edge. |
| `sw.js` | Pass-through service worker: makes the site installable, never serves stale files, and opens the app when a notification is tapped. |
| `manifest.webmanifest`, `icon-*.png`, `icon.svg` | PWA install metadata and icons (192, 512, maskable 512). |
| `tools/` | Playwright helper scripts for checking the UI (see below). |
| `docs/design-concepts/` | 3 alternative designs for the icon and start screen, waiting for the user to choose (see HANDOFF). |

## How the data flows

1. **Timetable** (`data.js`): departures per direction (`departures`, seconds since midnight, Israel time), stops
   `[code, name, lat, lon, offsetSec, city]`, `shape` (polyline) and `legs` (metres between stops).
2. **Real-time positions (main source):** `pollRelay()` in `main.js` → Worker → `curlbus.app/<stop>` → MoT SIRI.
   - A stop only lists buses due within about 30 minutes, so for each direction the app asks a few "probe" stops spread
     along the route (`probeStops()`, one every 25 minutes of travel, starting from the last stop).
   - Fixes are matched to scheduled departures (`gpsTrip()`). The newest fix per bus wins (`lastFix`), so an older cached
     answer can't pull a bus backwards.
   - Ages are measured against the server clock (`clockSkew`).
3. **Fallback:** if the relay fails, `pollOne()` uses the Open Bus Stride API (`open-bus-stride-api.hasadna.org.il`).
   It's an archive, about 15 minutes behind real time.
4. **Trips model** (`tripsFor(dir, t)`): the timetable plus the GPS delay.
   - **Estimated position now:** from the last fix, at the timetable's pace, capped at 14 m/s and 700 m.
   - **Standing detection:** two consecutive fixes less than 25 m apart (`trackMotion()`) mean the bus holds position, and
     `stillFor` counts how long it has stood.
   - **Phases:** `waiting / moving / stop / done`, plus the flags `fresh` (fix ≤ 240 s old) and `unseen` (no GPS while it
     should be running).
5. **Decision** (`decide(line, t)`): the tone `ok / prep / go / catch / gone / pick`, plus the leave time, computed from
   the ETA to my stop and my access time (walking minutes, a home point or live GPS).

Real-time facts measured on 2026-12-03:
- MoT/curlbus refresh roughly **every 30 s**.
- A fix is about **7–30 s old** when it is published.
- The app polls every **5 s**.

So "נקלט לפני ~20 שנ׳" ("captured ~20 s ago") right after an update is about as fresh as this data gets.

## Run locally

```bash
python3 -m http.server 8765        # in the repo root, then open http://localhost:8765/
# demo clock (no live data, fast time): http://localhost:8765/?t=07:30   (add &alerts to test leave alerts)
# test Shabbat screens: ?shabbat      night look: ?t=21:30 (or settings → מראה → כהה)
# force a relay URL (or disable it with an empty value): ?relay=https://…/   or   ?relay=
```

Checking the UI (Playwright with Chromium):

```bash
node tools/screens.js http://localhost:8765/ /tmp/shots     # phone / wide / landscape screenshots + console errors
node tools/mock-standing-bus.js http://localhost:8765/      # fake standing bus → checks the "עומד כבר…" labels
```

The console error `RTL Text Plugin failed to import…` from unpkg is harmless.

## Deploy

- **Site:** push to `main` → GitHub Pages rebuilds in 1–2 minutes.
  - **Always bump** the `?v=N` on `main.js` (and on `styles.css` / `data.js` when they change) in `index.html`.
  - Installed phones check `index.html` for a new `main.js?v=` and reload themselves (`checkUpdate()`).
- **Worker:** either paste `worker/worker.js` into the Cloudflare dashboard (Workers & Pages → `bus-relay` → Edit code →
  Deploy), or upload it via the API:
  ```bash
  curl -X PUT -H "Authorization: Bearer $CF_TOKEN" \
    "https://api.cloudflare.com/client/v4/accounts/$CF_ACCOUNT_ID/workers/scripts/bus-relay" \
    -F 'metadata={"main_module":"worker.js","compatibility_date":"2025-01-01"};type=application/json' \
    -F "worker.js=@worker/worker.js;type=application/javascript+module"
  ```
  - The token needs the "Edit Cloudflare Workers" permission. It is **not** stored in the repo.
  - The account ID is listed by `GET /client/v4/accounts`.

## Saved user state (localStorage, prefix `ka.`)

| Key | What it holds |
|---|---|
| `lines`, `primary` | Shown lines and the line in focus. |
| `dir` | `to` = leaving Kiryat Ata, `back` = returning. |
| `mode` | `plan` = when to leave, `map` = map only. |
| `mine` | Chosen stop per `line\|dir`. |
| `loc`, `access` | How the walk to the stop is measured. |
| `pref.*` | Layout, density and rotation. |
| `panel.hidden`, `panel.w.wide`, `panel.w.small` | Side panel hidden or not, and its width. |
| `alerts` | Leave-now alerts on or off. |
| `dirUse` | Direction usage per hour, used for smart direction. |
| `places` | Saved "home" / "work": `{ line, dir, stop }` each. |
| `onboarded` | The first-time guide was done (or skipped). |
| `pref.theme` | `auto` (dark after sunset) / `light` / `dark`. `pref.density` can also be `big`. |
| `hist.<line_ref>` | "Usually late" data from Open Bus, refreshed once a day. |
