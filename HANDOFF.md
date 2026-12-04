# Handoff: where the project stands (2026-12-03)

Read [`README.md`](README.md) first for the architecture. This file covers status, open decisions and how to work with the owner.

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
| UX pack 2 (v22) | **One answer:** a big countdown in a ring that empties and changes colour; numbers animate. **"עוד N תחנות"** pill plus a row of the last 8 stops with the bus moving toward mine. **Places:** "🏠 הביתה" / "💼 לעבודה" chips save line + direction + stop (tap = go, long-press = re-save). **"יצאתי מהבית":** follows the phone's GPS while walking and says "תספיק / תזרז / לא תספיק", with vibration on change; ends itself after boarding or 45 min. **Night mode:** dark colours + dark map after sunset (setting: by hour / light / dark). **Estimate vs. sure:** timetable-only buses are see-through with a dashed ring. **Usually late:** from the Open Bus archive (`siri_rides`, last 10 days, ride duration vs. plan), shown only when there's no live GPS. **Shabbat / night texts:** "שבת שלום" (Friday afternoon → Saturday night, only buses with live GPS are shown), "לילה טוב". **First-time guide:** 3 steps (line → stop → walking minutes), can be restarted from settings. **Big text** size option. Tested in demo mode and with mocked GPS. "Usually late" and Shabbat were not seen on a real Saturday. |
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

## ⚠️ Live data: curlbus rate-limits us (found 2026-12-04)

`curlbus.app` started answering the Worker with **HTTP 429**. The app then fell back to Stride, which runs ~10 min
behind, so users saw "picked up 9 minutes ago".

The fix (v27 + Worker redeployed):
- **Worker:**
  - caches each stop for 15 s;
  - after a 429, waits 20 s before asking curlbus again;
  - meanwhile serves the last good answer (up to 5 minutes old).
- **App:**
  - polls every 10 s;
  - keeps the live buses through relay failures shorter than 2 minutes, without falling back to Stride.

This only reduces the problem. The real fix is our own MoT SIRI access plus one shared collector (see the go-live notes
in the chat history: one fetcher, one shared snapshot file).

**Two agents work on this repo.** Always `git fetch` and merge `origin/main` before pushing. Bump `main.js?v=` to a
number **higher than the one on `main`**: phones only reload when the number changes.

## Known gaps / ideas not done

- **The `data.js` generator is missing from the repo.** The timetable is from 2026-11-29 and will go stale when MoT
  changes schedules.
  - Needed: a script that builds `KA_DATA` from the MoT GTFS for the chosen lines: departures per direction, stops with
    offsets, shape, and legs.
  - Stride's `gtfs_routes` / `gtfs_rides` endpoints can identify `line_ref`s. For example, line 80 has `line_ref` 3935/3932
    and line 80א has 3936/3934, and each runs once a day per direction.
- **The timetable is a weekday one only.** Friday and Saturday-night schedules are not in `data.js`. v22 hides
  timetable buses on Shabbat (Friday ~1.5 h before sunset → Saturday 1 h after sunset, from a rough monthly sunset
  table), but Friday morning and Saturday night still show weekday times. The `data.js` generator should store
  per-day timetables.
- **"Usually late" is rough:** it compares the whole ride's GPS duration with the planned duration and scales it to
  my stop. It doesn't know the start delay.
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
