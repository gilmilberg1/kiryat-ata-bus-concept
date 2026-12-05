# Handoff: where the project stands (2026-12-03)

Read [`README.md`](README.md) first for the architecture. This file covers status, open decisions and how to work with the owner.

## Two agents push to `main`

Always `git fetch origin main` and merge before pushing, and pick a `?v=N` higher than any used before (on `main` and on
`backup-before-reset-2026-12-04`, which holds the v22–v28 work the owner asked to roll back). Phones reload when the
main.js number *differs*, so a reused number can leave phones on a mix.

## Working with the owner

- **Language:** speak to the owner in **simple, plain Hebrew**. Use short answers with no jargon. They said explicitly
  that technical language and English were hard to follow. Explain *what changes for them*, not how the code works.
- **Publishing:** they gave **standing permission to publish to the live site without asking each time**. That means
  pushing to `main`, which is what GitHub Pages serves. Still test before publishing, and bump `?v=` in `index.html`.
- **What they want from the app:** see the lines they chose, where the buses are in real time, timetables and routes,
  and above all *when to leave home*.
- **Preferences they have shown:**
  - Real data over estimates, but they *asked for* the estimated position between fixes (see below).
  - Honest status (LIVE vs. estimated).
  - Little clutter.
  - A polished, high-quality look. They react strongly to designs they find ugly.
- **App store:** they don't want Play Store publishing. They install it on their own Android phone from Chrome
  ("Install app"), which creates a real installed app (WebAPK). Chrome reports the site as installable with no errors
  (checked via CDP `Page.getInstallabilityErrors`).

## ⏳ Open decision: new icon + start screen (waiting for the owner)

The owner rejected the current start screen (live map blurred behind a white card) and the current green icon as "קשים
מנשוא" (unbearable). Three completely different directions were mocked up and sent to them:
[`docs/design-concepts/concepts.png`](docs/design-concepts/concepts.png) (source: `concepts.html`).

- **א · Night stop sign:** black background, amber dot-matrix (LED) numerals like the electronic sign at the stop. The
  start screen *is* the live board of your stop.
- **ב · Clean editorial:** cream "paper" background, serif headline (Frank Ruhl Libre), one orange accent. The start
  screen answers one question, big: "מתי לצאת? 4 דקות" ("when to leave? 4 minutes").
- **ג · Bold yellow:** `#ffd60a` background with black, a chunky urban-brand feel, and black cards per line.

They may also mix them (icon from one, screen from another). It was offered, but not yet agreed, to restyle the whole app
to match the chosen direction.

**When they choose:**
1. Build the icon as an SVG and render PNGs with Playwright: 192, 512, and a maskable 512 with the art inside the 80% safe
   zone and the background full-bleed.
2. Replace the `.splash` markup in `index.html` and its CSS block in `styles.css` (starts at `.splash {`).
3. Keep the splash logic in `main.js`, near `// ---------- Full screen: tap to start`:
   - The splash exists only to get the user gesture that browser fullscreen requires.
   - It is removed automatically when the app runs installed (`isInstalled`).
   - The live line rows come from `lineNext(line)`.
4. Update `manifest.webmanifest`: `background_color` and `theme_color` match the installed app's launch screen. Bump the
   `?v=2` on the icons.
5. Tell the owner to remove and reinstall the app to see the new icon.

## Done and live (latest first)

| Area | What's there |
|---|---|
| "איך מגיעים ל...?" (v40) | **The app was redefined around one question.** Screens: `home` = "לאן נוסעים?" (one search box: my places, popular places, stops; Enter/🔎 = address search on OpenStreetMap Nominatim, Haifa-bay box, never while typing; "כבר בתחנה?" card → stop board), `route` = up to 3 ways ("צאו בעוד N דק׳ · 🚶→🚌→🚶 · מגיעים ב-HH:MM", the chosen card has "🚀 יוצאים לדרך"; map shows walking dotted + the bus legs), `go` = step by step (walk → wait → ride "עוד N תחנות" / "🔔 יורדים בתחנה הבאה" → "🎉 הגעתם", offer to save the place; GPS moves the steps, a button moves them by hand; notifications for leaving and getting off). **Routing** runs on the phone (`findRoutes` in `main.js`): stops within 900 m of start and destination, direct lines, and one change (stops ≤150 m apart) when no direct way is good; boarding time = live Ministry ETA at that stop (`arrivalsAt`), else the timetable. **All lines**: `tools/build-lines.js` added every line through Kiryat Ata (37 more, `auto: true`, shape drawn through the stops, cut to the Haifa bay, `lead` = seconds from the ride's real start to our first stop, used by `update-timetable.js`). Run it again by hand when lines change; the weekly workflow refreshes the times of all lines. Saved places: store `places` (old saved stops are migrated). Stop / trip / line screens still exist (stop board from "כבר בתחנה" or the map). |
| Lighter app (v38) | **First screen answers by itself:** with location allowed (`nearOk`) the app opens on `home`: greeting, a swipeable row of cards (`.hc`: my saved stops, then the 6 nearest, each with distance/walk, side of the road and the next bus), the map follows the middle card. **Map bubbles** (`renderHomeMap`): per card stop, a round dot with an arrow for the way buses leave (`stopBearing`) and the next bus above it (`nextShort`: live, else timetable, else 😴). **One search box** for stops and lines (typing "22" offers the line → `lines` wheel with `start`); the two tabs are gone. **Stop header**: name, side, number; small buttons ⇄ other side / 🔍 search / ☆; one-time tip (`tipLong`) instead of the long note; line filter chips only with 4+ lines. Rotate button removed from the map (still in settings), follow button only on a trip. Panel: tap the grip = half ↔ full, drag never hides it completely. |
| Stunning UX pass (v33) | **My stops:** ★ on a stop → save as 🏠 הבית / 💼 העבודה / ⭐ (store `favStops`); cards on the first screen with the live next bus (`renderHome`, `pollBoard` asks the relay for all saved stops at once); swipe sideways on the stop's big card/radar to the next saved stop. **Stop board:** one big answer (`.bh`, number rolls when it changes) + a 30‑minute **radar** (dots glide to the stop) + "אחר כך" list; friendly empty/error states ("שקט בתחנה כרגע 🌙" + next bus by timetable). **Long‑press** an arrival (600 ms) = reminder to leave (`setAlertFor`). **Line wheel** in "חיפוש קו": endless scroll-snap wheel, tick vibration, my lines first, typing still turns it, direction cards under it. **Map storytelling:** other stops dimmed on a stop board, dashed path from each known-line bus to the stop, `flyToBounds` between screens, View Transitions (row grows into the trip card). **Trip:** delivery-style strip "עוד N תחנות" with a moving bus; green "האוטובוס מגיע!" + vibration under 75 s. Panel listeners are per screen (`on()` + `screenAC`). Pull‑to‑refresh deliberately not added (conflicts with dragging the panel; data refreshes itself). |
| Stops & lines first (v32) | The app now answers "what arrives at my stop?" (default) and "where is my line?". **Screens** (`nav` stack in `main.js`, phone back button works through `history.pushState`): `home` (search a stop by name/number, or tap one on the map) → `stop` (every arrival the relay returns for that stop, all lines incl. ones not in `data.js`, filter chips, one row per trip) → `trip` (one bus at one stop: ETA, position, stop list, full timetable, follow, and the **"מתי כדאי לי לצאת?"** tool with walking minutes / saved point / my location and the leave alert). `lines` (search a line, ★ my lines) → `line` (route + buses; "בחירת התחנה שלי" per line+direction; the next bus that will reach that stop is highlighted, a bus that already passed doesn't count). **One prediction everywhere:** `arrival()` uses the Ministry's ETA for that trip at that stop when the relay lists it, otherwise our estimate (tagged "הערכה") or the timetable (tagged "לפי לוח זמנים"). Stop answers are cached per stop in `stopCache` (loading / error with retry / "אין הגעות בחצי השעה הקרובה"). Saved: `stop`, `recentStops`, `lines`, `mine`, `alertFor`. Removed: the "when to leave" home card, line tabs, mode setting, first-time guide, smart direction, "catch it by car". |
| Shabbat rest + back from v22 (v31) | **Shabbat/holiday screen:** from candle lighting (sunset −30 min, Haifa custom) until sunset +40 min on the last holy day, the app shows only a "שבת שלום" / "חג שמח" screen with candles and the time it returns, and stops all polling (`shabbatInfo`, `checkShabbat`; sunset is computed with the sunrise equation for Kiryat Ata; holidays from the Hebrew calendar via `Intl`). Test with `?shabbat`. **Brought back from v22 at the owner's request:** night mode (dark map + colours after sunset; setting "מראה"), timetable-only buses drawn see-through with a dashed ring, and the 3-step first-time guide (restart from settings). **Bus labels** now say only "נקלט לפני X" (or "יוצא ב-HH:MM" / "לפי לוח זמנים"). |
| Timetable per weekday (v30, data v12) | `tools/update-timetable.js` refreshes `departures` in `data.js` from Stride `gtfs_rides` (last 14 days, per Israel weekday, the date with the most rides). It writes `days: [sun..sat]` per direction; the app picks today's list (`applyDay`, checked every minute). A GitHub Action (`.github/workflows/timetable.yml`) runs it every Saturday night and publishes if the times changed. Stops/shapes/offsets are still not regenerated. |
| Bus labels (v29) | Every bus gets a small label (LIVE + age) in map-only mode or when no stop is chosen. Buses waiting at the first stop say "עוד לא יצא". |
| Relay batching (worker, 2026-12-04) | curlbus answered HTTP 429 to Cloudflare when each stop was a separate request. The worker now asks for all stops in one request (`47329+42513`), caches each stop for 5 s, serves the last good answer (≤180 s, listed in `stale`) while refused, and backs off 20 s after a 429. |
| Start screen + icon (v21) | Live map blurred behind a white card with live rows per line, plus a green icon with a maskable version. **Rejected by the owner, see above.** |
| Estimated position (v20) | Between fixes, buses move along the route at the timetable's pace (capped), and markers glide instead of jumping. |
| Standing detection (v20) | Two fixes at the same spot mean the bus is standing. It holds position, and the labels say "עומד בתחנה X כבר 0:35" (standing at stop X for 0:35) or "עומד בדרך (רמזור/פקק)" (standing on the road, light/traffic). The stop row shows "כאן · עומד N", and the rail chip pulses. Detection needs about 30 s, so short stops aren't caught. Only checked with a mocked bus (`tools/mock-standing-bus.js`): no real bus was standing during testing. |
| UX pack (v18–19) | Line picker opens over the map (not over the panel) and shows the next bus per line, with idle lines greyed. The side panel can be resized by dragging its edge, or hidden (with a button to bring it back). On the phone, a swipe on the list moves the sheet. The bus callout is shifted to stay on screen. |
| Live stop board (v18) | All lines at my stop, with MoT ETAs, from the relay. |
| Leave-now alerts (v18) | "עוד 2 דק׳ יוצאים" (2 more minutes to leave) and then "צאו עכשיו!" (leave now!), with vibration plus a system notification when the app is in the background. They only work while the app is open, and background timers may delay them by up to about 1 minute. |
| Smart direction (v18) | Learns the usual direction per hour of day and opens in it, with a toast saying so. |
| Real time (v13–17) | Cloudflare relay to curlbus (MoT SIRI) replaced Stride, which runs about 15 minutes late, as the main source. Polls every 5 s with a 5 s relay cache. Ages are shown in seconds. A bus never jumps back to an older fix. Clock skew is corrected. |

Earlier work (before this session): plan/map modes, multi-line selection, stop picker, location options (walking minutes,
home point, GPS), "catch it by car" suggestions, density and rotation settings, fullscreen handling, auto-update of
installed phones.

## Known gaps / ideas not done

- **Only departure times are regenerated** (weekly, see above). Stops, offsets, shapes and legs in `data.js` are from
  2026-11-29 and will go stale if MoT changes a route.
  - Needed: a script that builds `KA_DATA` from the MoT GTFS for the chosen lines: departures per direction, stops with
    offsets, shape, and legs.
  - Stride's `gtfs_routes` / `gtfs_rides` endpoints can identify `line_ref`s. For example, line 80 has `line_ref` 3935/3932
    and line 80א has 3936/3934, and each runs once a day per direction.
- **Two ETA sources can disagree by a few minutes.** The hero card uses the app's own position + timetable estimate, while
  the stop board uses MoT's ETA. The owner was told about this, and may later want the hero to use the MoT ETA.
- **Background alerts with the app fully closed** would need Web Push. That's possible with the existing Worker plus Cron
  Triggers and VAPID keys. It was suggested but not requested.
- **No real automated tests:** only the Playwright scripts in `tools/`. Before each publish, check at three sizes (phone
  390×844, wide 1280×800, landscape 844×390).

## Accounts and access (no secrets in the repo)

| What | Where |
|---|---|
| Site | GitHub Pages of this repo, served from `main`. |
| Worker `bus-relay` | The owner's Cloudflare account. Redeploy by pasting into the dashboard, or via the API with a Workers-edit token (the owner can create one: Profile → API Tokens → "Edit Cloudflare Workers" template). |
| Upstream data | `curlbus.app`: free, no key, but **no CORS**, which is why the Worker exists. Fallback is the Open Bus Stride API: free, no key. |
| Map | OpenFreeMap tiles (`tiles.openfreemap.org`), MapLibre + Leaflet from unpkg. |
