# UI/UX V2 — architecture

## Screens
V2 is enabled by `<html data-app="v2">` (root `index.html`). `classic/index.html` has no flag and keeps the legacy UI.

Four independent screens, switched by the bottom nav (`.v2-nav`, `data-nav`):

| Tab | Implementation | Notes |
|---|---|---|
| Home | `.v2-page[data-page=home]`, rendered by `app-v2.js` | Normal scrolling page. Nearest/preferred station, next reachable bus, leave-time, upcoming arrivals, search, saved places. No background map. |
| Lines | `.v2-page[data-page=lines]` | One compact row per line (badge, destination, star). Directions appear only after tapping a row. |
| Map | Legacy Leaflet/MapLibre map + draggable sheet | The only screen with a full-screen map and a draggable sheet. Idle view `map`, plus stop/line/trip/route/go views. |
| Favorites | `.v2-page[data-page=fav]` | Saved places, stops and lines with edit (rename) and remove. |

When the tab is not `map`, `body:not([data-tab="map"])` hides all map UI. Pages are `position: fixed` with the bottom inset `var(--v2-nav-h) + var(--v2-safe-bottom)`, so content never sits behind the nav or the system bars.

## Modules
- `main.js` — engine (live relay, predictions, timetables, routing, alerts, Shabbat) and the Map screen. In V2 it exposes `window.KA_CORE` and fires `ka-core-ready`.
- `app-v2.js` — shell: router, Home, Lines, Favorites and the search panel. Exposes `window.KA_V2` (`show(tab, opts)`, `tab`, `tick()`).

## History
- The shell pushes `{v2tab: name}` (and `{v2tab:"home", search:1}` for search).
- Map-view entries are the legacy `{ka:1}` states. The legacy popstate handler only acts while the Map tab is shown.
- On popstate the shell maps the state to a tab (`ka` → map, null → home), so the selected tab always matches the content.

## Themes
`pref.uiTheme` (`midnight` | `clean`) sets `data-uitheme`. All colours are variables in `css/tokens.css`; components are in `css/v2.css`. Switching themes re-renders the current page in place and keeps the state.

## Fullscreen
No floating pill in V2. The fullscreen toggle (`#fsToggle`) is in Settings.

## Tests
Scripted user flows in Playwright (open → next bus, line → direction → map → track bus, station departures + reminder, favorite save/remove, theme switch), for both themes at 360×800 and 390×844, browser and PWA (safe-area) viewports, plus landscape and desktop checks. Each run asserts that no content is hidden behind the nav, there is no sideways overflow, and the console has no errors.
