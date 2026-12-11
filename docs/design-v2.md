# UI/UX V2: design architecture

## Where it lives
- `/v2/index.html` is the V2 page. It loads the same `main.js`, `data.js` and `styles.css` as the live page, plus
  `css/tokens.css` and `css/v2.css`.
- The live page `/index.html` has no `data-app="v2"` attribute. Every V2 branch in `main.js` checks `V2`, so the live
  page keeps the previous behaviour (number wheel, old theme picker).
- The data engine is unchanged: relay requests, timetables, route planning, walking times, notifications, Shabbat
  behaviour, the service worker and the PWA manifest.

## Themes
- `css/tokens.css` defines every colour and radius as a CSS variable. Two complete sets exist:
  - `:root[data-app="v2"][data-uitheme="midnight"]`: Midnight Transit, navy with turquoise glow, dark map.
  - `:root[data-app="v2"][data-uitheme="clean"]`: Clean Transit, white with emerald accents, light map.
- The choice is stored as `localStorage["ka.pref.uiTheme"]` (`"midnight"` or `"clean"`). `applyTheme()` in
  `main.js` writes `data-uitheme` on `<html>`, and picks the matching map style.
- Settings (the gear button) shows both themes with previews. The older light/dark switch is hidden on V2 because the
  theme now controls colours.

## Components (`css/v2.css`)
- `.v2-nav`: the bottom navigation (בית, קווים, מפה, מועדפים), with 44px touch targets and safe-area padding.
- `.v2-shortcuts` and `.v2-sc`: home, work and favourites on the home screen.
- `.lc`, `.lc-dir`: line cards (both directions, full destination names, next departure). They replace the wheel.
- `.v2-remind`: visible reminder button on each departure (replaces the hidden long press on V2).
- `.v2-leave`: "צאו בעוד N דק׳" on the nearest-stop card, computed from the live bus and the walk time.
- `.v2-ic`: SVG icon style. `main.js` swaps emoji for these icons on V2 screens (`v2Icons`, `V2_ICON_PATHS`).

## Code map (`main.js`)
- `V2`: the flag, read from `document.documentElement.dataset.app`.
- `applyTheme()`, `uiTheme()`: theme state.
- `buildLinesV2()`: line cards and filter. `buildLines()` calls it when `V2` is set.
- `buildHome()`: shortcuts row for V2.
- `buildStop()` / `renderStop()`: visible reminder buttons on V2, and the long press is turned off.
- `snapHeights()`: on V2 the bottom sheet stands 68px above the navigation.
- `renderHome()`: the leave-time text for the nearest stop.

## Known limits (stage 3 candidates)
- The map and favourites tabs open the home screen, not a dedicated map or favourites screen.
- Some screens from the data (route planning details) still use the older layout classes.
