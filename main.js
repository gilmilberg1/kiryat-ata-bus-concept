(function () {
  "use strict";

  const DATA = window.KA_DATA;
  const params = new URLSearchParams(location.search);
  // V2 design (pages with <html data-app="v2">): app-v2.js owns Home, Lines and Favorites; this file keeps the engine
  // and the Map screen (map + draggable sheet). Pages without the attribute keep the previous interface.
  const V2 = document.documentElement.dataset.app === "v2";
  const DEMO_T = (() => { const m = /^(\d\d):(\d\d)$/.exec(params.get("t") || ""); return m ? m[1] * 3600 + m[2] * 60 : null; })();
  const DEMO = DEMO_T != null || params.has("demo");
  const SPEEDS = [10, 30, 1];
  const BUFFER = 60;                 // spare seconds when leaving home
  const CAR_MS = 8.3, PARK = 60;     // ~30 km/h in town + a minute to stop the car
  const WALK_MS = 1.25;              // ~4.5 km/h, route factor applied separately
  const STRIDE = "https://open-bus-stride-api.hasadna.org.il";
  // Live positions in real time: our Cloudflare Worker relays curlbus.app (Ministry of Transport SIRI). See worker/.
  // Stride (above) is only a fallback: it is an archive and runs ~15 minutes behind.
  const RELAY = params.has("relay") ? params.get("relay") : "https://bus-relay.gilmilberg1.workers.dev/";
  const POLL_MS = 5000;   // the live feed refreshes about every 30 s; ask often so a new fix shows within seconds
const GPS_FRESH = 240, GPS_STALE = 720; // seconds: LIVE only if the fix is this recent; older fixes are ignored

  const BUS_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" fill="currentColor" d="M7 2h10a3 3 0 0 1 3 3v11.5a1.5 1.5 0 0 1-1 1.41V20a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1v-1.5H8V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-2.09a1.5 1.5 0 0 1-1-1.41V5a3 3 0 0 1 3-3zM6.5 5.5v5.5h11V5.5zM8 13.5a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5zm8 0a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5z"/></svg>`;
  const PERSON_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M13.5 5.5c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zM9.8 8.9L7 23h2.1l1.8-8 2.1 2v6h2v-7.5l-2.1-2 .6-3C14.8 12 16.8 13 19 13v-2c-1.9 0-3.5-1-4.3-2.4l-1-1.6c-.4-.6-1-1-1.7-1-.3 0-.5.1-.8.1L6 8.3V13h2V9.6l1.8-.7"/></svg>`;
  const CAR_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.5 16c-.83 0-1.5-.67-1.5-1.5S5.67 13 6.5 13s1.5.67 1.5 1.5S7.33 16 6.5 16zm11 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM5 11l1.5-4.5h11L19 11H5z"/></svg>`;
  const PIN_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"/></svg>`;
  const HOME_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3 2 12h3v8h5v-6h4v6h5v-8h3z"/></svg>`;
  const CLOCK_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 10.6 3.2 1.9-.8 1.3L11 13.2V7h2z"/></svg>`;
  const STOP_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M11 2h2v3h5a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-5v8h-2v-8H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5zM7 7v5h10V7z"/></svg>`;
  const SEARCH_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" d="M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM15.5 15.5 20 20"/></svg>`;
  const BACK_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>`;
  // V2 icon set: emoji in the data are swapped for these SVG icons on V2 screens only.
  const V2_ICON_PATHS = {
    bag: '<path d="M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2"/>',
    bus: '<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 11h14M8 21l2-4M16 21l-2-4"/>',
    train: '<rect x="6" y="3" width="12" height="14" rx="3"/><path d="M6 11h12M9 21l2-4M15 21l-2-4"/>',
    home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
    work: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5h6v2"/>',
    star: '<path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/>',
    health: '<path d="M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6z"/>',
    sofa: '<path d="M4 11V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3M3 11h18v6H3zM5 17v3M19 17v3"/>',
    pin: '<path d="M12 21s-6-5.4-6-11a6 6 0 0 1 12 0c0 5.6-6 11-6 11z"/><circle cx="12" cy="10" r="2"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/>',
    moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  };
  const V2_EMOJI = { "🛍️": "bag", "🛍": "bag", "🚌": "bus", "🚍": "bus", "🚆": "train", "🚊": "train", "🏠": "home", "💼": "work", "⭐": "star", "🏥": "health", "🛋️": "sofa", "🛋": "sofa", "🚏": "pin", "📍": "pin", "☀️": "sun", "☀": "sun", "🌙": "moon" };
  const v2Svg = name => `<svg viewBox="0 0 24 24" aria-hidden="true" class="v2-ic">${V2_ICON_PATHS[name]}</svg>`;
  // Walk the text of a V2 screen and swap known emoji for SVG icons (text nodes only; data is untouched).
  function v2Icons(root) {
    if (!V2 || !root) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
    const re = new RegExp(Object.keys(V2_EMOJI).map(e => e.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "g");
    nodes.forEach(n => {
      if (!re.test(n.data)) return;
      re.lastIndex = 0;
      const span = document.createElement("span");
      span.innerHTML = n.data.replace(re, m => v2Svg(V2_EMOJI[m]));
      n.replaceWith(...span.childNodes);
    });
  }
  const BELL_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/></svg>`;
  const FOLLOW_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2l7 19-7-4-7 4z"/></svg>`;
  // Top-down bus (front = top), rotated to the road heading like ride-hailing cars.
  const vehSvg = c => `<svg class="veh-sprite" viewBox="0 0 28 60" aria-hidden="true">
    <rect x="0" y="9" width="3" height="6" rx="1.2" style="fill:${c}"/><rect x="25" y="9" width="3" height="6" rx="1.2" style="fill:${c}"/>
    <rect x="2" y="1" width="24" height="58" rx="7" style="fill:${c}" stroke="#fff" stroke-width="2"/>
    <path d="M5.5 6.5Q14 3 22.5 6.5L21.5 13Q14 11 6.5 13Z" fill="#0f172a" opacity=".8"/>
    <rect x="5.5" y="16" width="17" height="36" rx="3.5" fill="#fff" opacity=".18"/>
    <rect x="8.5" y="21" width="11" height="9" rx="2" fill="#fff" opacity=".6"/>
    <rect x="9.5" y="37" width="9" height="6" rx="1.5" fill="#fff" opacity=".35"/>
    <rect x="6" y="54" width="16" height="2.6" rx="1.3" fill="#0f172a" opacity=".45"/>
  </svg>`;

  // ---------- Storage (private mode safe) ----------
  const store = {
    get(k, d) { try { const v = localStorage.getItem("ka." + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("ka." + k, JSON.stringify(v)); } catch (e) { /* ignore */ } }
  };

  // ---------- Time (Israel local seconds since midnight) ----------
  const ilFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jerusalem", hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const ilSeconds = date => { const [h, m, s] = ilFmt.format(date).split(":").map(Number); return (h % 24) * 3600 + m * 60 + s; };
  const nowIL = () => ilSeconds(new Date()) + (Date.now() % 1000) / 1000;
  const fmtClock = s => { s = Math.floor(s); return String(Math.floor(s / 3600) % 24).padStart(2, "0") + ":" + String(Math.floor(s / 60) % 60).padStart(2, "0"); };
  const mins = s => Math.max(1, Math.round(s / 60));
  const ago = s => s < 60 ? `${Math.max(5, Math.round(s / 5) * 5)} שנ׳` : `${mins(s)} דק׳`; // "picked up N ago"
  const fmtDur = s => s < 60 ? `${Math.max(5, Math.round(s / 5) * 5)} שנ׳` : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")} דק׳`;
  const fmtEta = s => s < 45 ? "מגיע" : mins(s) + " דק׳";

  // ---------- Sun times in Kiryat Ata (for night mode and Shabbat) ----------
  const ilDateFmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit" });
  const ilToday = () => ilDateFmt.format(new Date()).split("-").map(Number); // [y, m, d]
  const addDays = ([y, m, d], n) => { const x = new Date(Date.UTC(y, m - 1, d + n)); return [x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate()]; };
  const dayIndex = ([y, m, d]) => new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  // Standard sunrise equation; returns Israel local seconds since midnight.
  function sunTimes([y, m, d]) {
    const lat = 32.81 * rad, lon = 35.11, deg = Math.PI / 180;
    const jd = Date.UTC(y, m - 1, d, 10) / 864e5 + 2440587.5;
    const n = Math.ceil(jd - 2451545 + 0.0008), js = n - lon / 360;
    const M = (357.5291 + 0.98560028 * js) % 360;
    const C = 1.9148 * Math.sin(M * deg) + 0.02 * Math.sin(2 * M * deg) + 0.0003 * Math.sin(3 * M * deg);
    const lam = (M + C + 180 + 102.9372) % 360;
    const jt = 2451545 + js + 0.0053 * Math.sin(M * deg) - 0.0069 * Math.sin(2 * lam * deg);
    const dec = Math.asin(Math.sin(lam * deg) * Math.sin(23.4397 * deg));
    const w = Math.acos((Math.sin(-0.833 * deg) - Math.sin(lat) * Math.sin(dec)) / (Math.cos(lat) * Math.cos(dec))) / deg;
    const toIL = j => ilSeconds(new Date((j - 2440587.5) * 864e5));
    return { rise: toIL(jt - w / 360), set: toIL(jt + w / 360) };
  }
  // Shabbat and the Torah holidays (Israel: one day each).
  const hebFmt = new Intl.DateTimeFormat("en-u-ca-hebrew", { month: "long", day: "numeric", timeZone: "UTC" });
  const YOMTOV = ["1 Tishri", "2 Tishri", "10 Tishri", "15 Tishri", "22 Tishri", "15 Nisan", "21 Nisan", "6 Sivan"];
  function holyDay(date) {
    if (dayIndex(date) === 6) return "shabbat";
    const p = Object.fromEntries(hebFmt.formatToParts(new Date(Date.UTC(date[0], date[1] - 1, date[2], 12))).map(x => [x.type, x.value]));
    return YOMTOV.includes(`${p.day} ${p.month}`) ? "chag" : null;
  }
  const CANDLES = 30 * 60, HAVDALA = 40 * 60; // Haifa custom: candles 30 min before sunset; ends ~40 min after
  // While Shabbat or a holiday is in: { until (local seconds on the last day), days (until then), chag }.
  function shabbatInfo() {
    if (params.has("shabbat")) return { until: 18 * 3600 + 23 * 60, days: 1, chag: false };
    if (DEMO) return null;
    const today = ilToday(), t = ilSeconds(new Date()), set = sunTimes(today).set;
    let start = null;
    if (holyDay(today) && t < set + HAVDALA) start = 0;
    else if (holyDay(addDays(today, 1)) && t > set - CANDLES) start = 1;
    if (start == null) return null;
    let k = start, chag = false;
    while (holyDay(addDays(today, k + 1))) k++;
    for (let i = start; i <= k; i++) if (holyDay(addDays(today, i)) === "chag") chag = true;
    return { until: sunTimes(addDays(today, k)).set + HAVDALA, days: k, chag };
  }

  const lineById = id => DATA.lines.find(l => l.id === id);
  const validIds = ids => (Array.isArray(ids) ? ids : []).filter(lineById);
  const state = {
    lines: validIds(store.get("lines", null)),   // "my lines" (saved in line search)
    primary: lineById(store.get("primary", "21")) ? store.get("primary", "21") : "21", // line on the line / trip screen
    dir: store.get("dir", "to"),
    stop: store.get("stop", null),         // the stop whose board opens first
    mine: store.get("mine", {}),           // my stop per line|direction
    loc: Object.assign({ how: "minutes", minutes: store.get("access", 5), point: null }, store.get("loc", {})),
    gpsPos: null,
    speedIdx: 0,
    simT: DEMO ? (DEMO_T != null ? DEMO_T : 7 * 3600 + 50 * 60) : nowIL(),
    follow: false,
    showPassed: false,
    picking: false,
    pickMap: false,
    pickingHome: false,
    gps: new Map()                         // line_ref -> { trips: Map(dep -> fix), at, error }
  };
  const T = () => DEMO ? state.simT : nowIL();
  // Timetable of today's weekday (data.js "days": Sun..Sat). Old data.js without "days" keeps "departures".
  const ilDow = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Jerusalem", weekday: "short" });
  let dayShown = -1;
  const applyDay = () => {
    const d = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(ilDow.format(new Date()));
    if (d === dayShown) return false;
    dayShown = d;
    for (const l of DATA.lines) for (const dir of Object.values(l.dirs)) {
      if (!dir.weekday) dir.weekday = dir.departures;
      dir.departures = dir.days && dir.days[d] ? dir.days[d] : dir.weekday;
    }
    return true;
  };
  applyDay();
  const tomorrowFirst = dir => {
    const list = dir.days ? dir.days[(dayShown + 1) % 7] : dir.weekday;
    return list && list.length ? list[0] : null;
  };
  const primaryLine = () => lineById(state.primary);
  const dirOf = line => line.dirs[state.dir] || line.dirs.to || Object.values(line.dirs)[0];
  const ctxKey = line => `${line.id}|${state.dir}`;
  const mineIdx = line => {
    const code = state.mine[ctxKey(line)];
    const i = dirOf(line).stops.findIndex(s => s[0] === code);
    return i < 0 ? null : i;
  };
  const saveLoc = () => store.set("loc", state.loc);

  // ---------- Stops we know (every stop of our lines) and where the buses there go ----------
  const shortName = n => String(n).split("-")[0].trim();
  const STOPS = new Map();          // code (string) -> { code, name, ll, city, serves: [{ line, dirKey, i, last, to }] }
  const REF = new Map();            // line_ref (string) -> { line, dirKey }
  DATA.lines.forEach(l => Object.entries(l.dirs).forEach(([k, d]) => {
    REF.set(String(d.line_ref), { line: l, dirKey: k });
    d.stops.forEach((s, i) => {
      const code = String(s[0]);
      let st = STOPS.get(code);
      if (!st) STOPS.set(code, st = { code, name: s[1], ll: [s[2], s[3]], city: s[5], serves: [] });
      st.serves.push({ line: l, dirKey: k, i, last: i === d.stops.length - 1, to: shortName(d.to) });
    });
  }));
  const stopArr = st => [st.code, st.name, st.ll[0], st.ll[1], 0, st.city]; // the data.js stop shape
  // Name + number + which lines leave from here and where to: tells apart two stops of the same name across the road.
  // Which side of the road: where the buses from this stop are heading.
  // Every line gets its own color: ours from data.js, any other line a steady color from its number.
  const MORE_COLORS = ["#7c3aed", "#ca8a04", "#db2777", "#4f46e5", "#65a30d", "#0284c7", "#b45309", "#9333ea", "#0f766e", "#dc2626"];
  function nameColor(name) {
    const l = lineById(String(name));
    if (l) return l.color;
    let h = 0;
    for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return MORE_COLORS[h % MORE_COLORS.length];
  }
  const visitColor = v => { const r = REF.get(String(v.line)); return r ? r.line.color : nameColor(v.line_name); };
  function stopSide(st) {
    const tos = [...new Set(st.serves.filter(x => !x.last).map(x => shortName(x.to)))];
    return tos.length ? `לכיוון ${tos.slice(0, 2).join(" / ")}${tos.length > 2 ? "…" : ""}` : "תחנה אחרונה (ירידה בלבד)";
  }
  // The stop across the road: same name nearby, or a very close stop.
  function otherSide(st) {
    let best = null, bd = Infinity;
    for (const o of STOPS.values()) {
      if (o === st) continue;
      const d = L.latLng(st.ll).distanceTo(o.ll), score = o.name === st.name ? d : d + 1000;
      if ((o.name === st.name ? d < 400 : d < 60) && score < bd) { bd = score; best = o; }
    }
    return best;
  }
  function lineIds(st) {
    const ids = [...new Set(st.serves.map(x => x.line.id))];
    return ids.length ? `${ids.length > 1 ? "קווים" : "קו"} ${ids.join(", ")}` : "";
  }
  function stopDetail(st) {
    const go = st.serves.filter(x => !x.last), ids = [...new Set(go.map(x => x.line.id))], tos = [...new Set(go.map(x => x.to))];
    return `תחנה ${st.code}${st.city ? " · " + st.city : ""}` + (ids.length
      ? ` · ${ids.length > 1 ? "קווים" : "קו"} ${ids.join(", ")} לכיוון ${tos.slice(0, 2).join(" / ")}${tos.length > 2 ? "…" : ""}`
      : " · תחנה אחרונה");
  }
  const stopCache = new Map();      // stop code -> { at, visits, err }: the Ministry's arrivals at that stop
  function storeVisits(codes, body) {
    const failed = new Set((body.errors || []).map(e => String(e).split(":")[0].trim()));
    for (const c of codes) {
      if (failed.has(c)) { markFailed([c]); continue; }
      stopCache.set(c, { at: Date.now(), visits: (body.visits || []).filter(v => String(v.stop) === c), err: false });
    }
  }
  function markFailed(codes) {
    for (const c of codes) stopCache.set(c, Object.assign({ visits: null, at: 0 }, stopCache.get(c), { err: true }));
  }
  let shabbatOn = false; // the app rests on Shabbat / holidays (see checkShabbat)

  // ---------- Geometry ----------
  const R = 6371000, rad = Math.PI / 180;
  function dist(a, b) {
    const dLat = (b[0] - a[0]) * rad, dLng = (b[1] - a[1]) * rad;
    const x = dLng * Math.cos((a[0] + b[0]) / 2 * rad);
    return Math.sqrt(x * x + dLat * dLat) * R;
  }
  function bearing(a, b) {
    const dx = (b[1] - a[1]) * Math.cos(a[0] * rad), dy = b[0] - a[0];
    return Math.atan2(dx, dy) / rad;
  }
  const stopLL = s => [s[2], s[3]];
  const myPoint = () => state.loc.how === "gps" ? state.gpsPos : state.loc.how === "point" ? state.loc.point : null;
  const walkSec = (from, stop) => dist(from, stopLL(stop)) * 1.3 / WALK_MS + 30;
  const accessSec = stop => { const p = myPoint(); return p ? walkSec(p, stop) : state.loc.minutes * 60; };
  const driveSec = (from, stop) => dist(from, stopLL(stop)) * 1.35 / CAR_MS + PARK;

  function prepareDir(dir) {
    const c = dir.shape, cum = [0];
    for (let i = 1; i < c.length; i++) cum.push(cum[i - 1] + dist(c[i - 1], c[i]));
    const total = cum[cum.length - 1];
    const k = total / (dir.legs.reduce((s, l) => s + l, 0) || 1);
    let stopD = [0];
    dir.legs.forEach(l => stopD.push(stopD[stopD.length - 1] + l * k));
    if (dir.auto && c.length === dir.stops.length) stopD = cum.slice(); // drawn through the stops: each stop is a shape point
    const off = dir.stops.map(s => s[4]);
    Object.assign(dir, { cum, total, stopD, off, dur: off[off.length - 1] });
  }
  DATA.lines.forEach(l => Object.values(l.dirs).forEach(prepareDir));

  function pointAt(dir, d) {
    const { cum, shape } = dir;
    d = Math.max(0, Math.min(dir.total, d));
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= d) lo = m; else hi = m; }
    const f = (d - cum[lo]) / ((cum[hi] - cum[lo]) || 1);
    const a = shape[lo], b = shape[hi];
    return { ll: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], seg: lo };
  }
  function sliceRoute(dir, d0, d1) {
    d0 = Math.max(0, d0); d1 = Math.min(dir.total, d1);
    if (d1 <= d0) return [];
    const out = [pointAt(dir, d0).ll];
    for (let i = 0; i < dir.cum.length; i++) if (dir.cum[i] > d0 && dir.cum[i] < d1) out.push(dir.shape[i]);
    out.push(pointAt(dir, d1).ll);
    return out;
  }
  // Heading from a short look-ahead so the vehicle doesn't jitter on tiny segments.
  function headingAt(dir, d) {
    const a = d + 30 <= dir.total ? d : dir.total - 30;
    return bearing(pointAt(dir, a).ll, pointAt(dir, a + 30).ll);
  }
  function legAt(arr, v) {
    let i = 0;
    while (i < arr.length - 2 && arr[i + 1] <= v) i++;
    return i;
  }
  function schedOffsetAt(dir, d) {
    const i = legAt(dir.stopD, d);
    const f = Math.max(0, Math.min(1, (d - dir.stopD[i]) / ((dir.stopD[i + 1] - dir.stopD[i]) || 1)));
    return dir.off[i] + (dir.off[i + 1] - dir.off[i]) * f;
  }
  function distAtElapsed(dir, e) {
    if (e <= 0) return 0;
    if (e >= dir.dur) return dir.total;
    const i = legAt(dir.off, e);
    const f = (e - dir.off[i]) / ((dir.off[i + 1] - dir.off[i]) || 1);
    return dir.stopD[i] + (dir.stopD[i + 1] - dir.stopD[i]) * f;
  }
  function project(dir, lat, lon) {
    const cosL = Math.cos(lat * rad);
    let best = Infinity, bestD = 0;
    for (let i = 1; i < dir.shape.length; i++) {
      const a = dir.shape[i - 1], b = dir.shape[i];
      const ax = (a[1] - lon) * cosL, ay = a[0] - lat, bx = (b[1] - lon) * cosL, by = b[0] - lat;
      const vx = bx - ax, vy = by - ay, len2 = vx * vx + vy * vy || 1e-12;
      const t = Math.max(0, Math.min(1, -(ax * vx + ay * vy) / len2));
      const px = ax + vx * t, py = ay + vy * t, dd = px * px + py * py;
      if (dd < best) { best = dd; bestD = dir.cum[i - 1] + (dir.cum[i] - dir.cum[i - 1]) * t; }
    }
    return bestD;
  }

  // ---------- Trips (timetable + live GPS delay) ----------
  function tripsFor(dir, t) {
    const live = state.gps.get(dir.line_ref);
    // A scheduled trip can have several buses (reinforcements), and GPS can show trips the stored timetable lacks.
    const deps = live ? [...new Set([...dir.departures, ...live.trips.keys()])].sort((a, b) => a - b) : dir.departures;
    const runs = deps.flatMap(dep => (live && live.trips.get(dep) || [null]).map(g => ({ dep, g })));
    const seenKeys = new Set();
    return runs.flatMap(({ dep, g }) => {
      // A bus that stopped reporting must not keep "driving" on the map.
      if (g && t - g.rec > GPS_STALE) { if (!dir.departures.includes(dep)) return []; g = null; }
      const key = g ? `${dep}|${g.id}` : `${dep}`;
      if (seenKeys.has(key)) return [];
      seenKeys.add(key);
      let delay = g ? g.delay : 0, stillFor = null, held = false;
      // Estimated position "now": from the last fix, keep going at the timetable's pace, but not more than a
      // plausible distance (14 m/s, at most 700 m). A bus that is standing stays where it stands.
      if (g && t - dep - delay > 0) {
        const age = Math.max(0, t - g.rec);
        let dEst;
        if (g.still != null) { dEst = g.d; stillFor = Math.max(0, t - g.still); held = true; }
        else dEst = Math.max(g.d, Math.min(distAtElapsed(dir, t - dep - delay), g.d + Math.min(age * 14, 700)));
        delay = t - dep - schedOffsetAt(dir, dEst);
      }
      const e = t - dep - delay;
      let lastIdx = -1;
      for (let j = 0; j < dir.off.length && dir.off[j] <= e; j++) lastIdx = j;
      let atIdx = lastIdx >= 0 && e - dir.off[lastIdx] < 20 ? lastIdx : null;
      if (held) {
        const near = dir.stopD.findIndex(sd => Math.abs(sd - g.d) < 40);
        atIdx = near >= 0 ? near : null;
      }
      const phase = e < 0 ? "waiting" : e > dir.dur + 20 ? "done" : (atIdx != null || held) ? "stop" : "moving";
      const age = g ? Math.max(0, t - g.rec) : null;
      // Scheduled, should be well on its way, but no GPS while the feed works: it may not be running at all.
      const unseen = !g && !DEMO && !!live && !live.error && e > 480 && phase !== "done";
      return [{ dep, key, delay, gps: g, age, fresh: !!g && age <= GPS_FRESH, unseen, stillFor, e, d: held ? g.d : distAtElapsed(dir, e), lastIdx, nextIdx: lastIdx + 1, atIdx, phase }];
    });
  }
  const etaAt = (dir, trip, j, t) => trip.dep + trip.delay + dir.off[j] - t;
  const isActive = x => x.phase === "moving" || x.phase === "stop";

  // ---------- Live GPS ----------
  // One GPS fix -> a bus on our route: which scheduled departure it belongs to, how late it runs, where it is.
  function gpsTrip(dir, sched, rec, lat, lon) {
    const near = dir.departures.reduce((b, x) => Math.abs(x - sched) < Math.abs(b - sched) ? x : b, Infinity);
    const dep = Math.abs(near - sched) <= 300 ? near : Math.round(sched / 60) * 60;
    const d = project(dir, lat, lon);
    let delay = rec - (dep + schedOffsetAt(dir, d));
    // Still at the terminus before departure time: not early, just waiting.
    if (d < 150) delay = Math.max(0, delay);
    delay = Math.max(-600, Math.min(2400, delay));
    return { dep, delay, rec, d };
  }
  const addTrip = (trips, x, id) => { if (!trips.has(x.dep)) trips.set(x.dep, []); trips.get(x.dep).push({ id, delay: x.delay, rec: x.rec, d: x.d, still: x.still == null ? null : x.still }); };
  // Two fixes in a row at the same spot = the bus is standing (at a stop, a light, in traffic). Remember since when.
  const motion = new Map();
  function trackMotion(k, x) {
    const m = motion.get(k);
    if (m && x.rec > m.rec) x.still = Math.abs(x.d - m.d) < 25 ? (m.still != null ? m.still : m.rec) : null;
    else x.still = m && x.rec === m.rec ? m.still : null;
    if (!m || x.rec >= m.rec) motion.set(k, { rec: x.rec, d: x.d, still: x.still });
    return x;
  }
  const parseTs = s => new Date(String(s).replace(" ", "T")); // curlbus: "2026-12-03 18:06:24+02:00" (Safari needs the T)

  // Real time: a stop lists only buses due within ~30 minutes, so ask a few stops spread along the route.
  const PROBE_GAP = 1500;
  function probeStops(dir) {
    const st = dir.stops, out = [st[st.length - 1][0]];
    for (let i = st.length - 1; ;) {
      const target = st[i][4] - PROBE_GAP;
      if (target <= 300) break;
      let j = i - 1;
      while (j > 0 && st[j][4] > target) j--;
      if (j <= 0) break;
      out.push(st[j][0]); i = j;
    }
    return out;
  }
  const lastFix = new Map();   // newest fix seen per bus, so an older cached answer never pulls a bus backwards
  let clockSkew = 0;           // phone clock minus server clock (ms): ages must not depend on a wrong phone clock
  async function pollRelay(dirs, extra) {
    const stops = [...new Set(dirs.flatMap(probeStops).map(String).concat(extra))];
    const chunks = [];
    for (let i = 0; i < stops.length; i += 8) chunks.push(stops.slice(i, i + 8));
    const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 20000);
    try {
      const answers = await Promise.all(chunks.map(async c => {
        const sent = Date.now();
        try {
          const res = await fetch(`${RELAY}?stops=${c.join(",")}`, { cache: "no-store", signal: ctrl.signal });
          if (!res.ok) throw new Error(res.status);
          const body = await res.json(), got = Date.now();
          if (body.at) clockSkew = (sent + got) / 2 - Date.parse(body.at);
          storeVisits(c, body);
          return body;
        } catch (e) { markFailed(c); throw e; }
      }));
      const visits = answers.flatMap(a => a.visits || []);
      for (const [k, v] of lastFix) if (Date.now() - v.fix > 1800e3) { lastFix.delete(k); motion.delete(k); }
      for (const dir of dirs) {
        const best = new Map(); // the same bus shows up at several stops: keep its newest fix
        for (const v of visits) {
          if (String(v.line) !== String(dir.line_ref) || v.lat == null) continue;
          const fix = parseTs(v.fix).getTime() + clockSkew; // in phone-clock time
          if (!(Math.abs(fix - Date.now()) < 3600e3)) continue;
          const k = v.trip + "|" + v.vehicle;
          if (!best.has(k) || best.get(k).fix < fix) best.set(k, Object.assign({}, v, { fix }));
        }
        for (const [k, v] of best) {
          const prev = lastFix.get(k);
          if (prev && prev.fix > v.fix) best.set(k, prev); else lastFix.set(k, v);
        }
        const trips = new Map();
        for (const [k, v] of best) addTrip(trips, trackMotion(k, gpsTrip(dir, ilSeconds(parseTs(v.departed)), ilSeconds(new Date(v.fix)), v.lat, v.lon)), k);
        state.gps.set(dir.line_ref, { trips, at: Date.now(), error: false, src: "live" });
      }
    } finally { clearTimeout(timer); }
  }

  // Fallback: Open Bus Stride (an archive, about 15 minutes behind real time).
  async function pollOne(dir) {
    const ref = dir.line_ref;
    const since = new Date(Date.now() - 25 * 60000).toISOString().slice(0, 19) + "Z";
    const until = new Date().toISOString().slice(0, 19) + "Z";
    // Server-side ordering makes Stride time out (HTTP 500); sort locally instead.
    const url = `${STRIDE}/siri_vehicle_locations/list?siri_routes__line_ref=${ref}&siri_routes__operator_ref=3` +
      `&recorded_at_time_from=${since}&recorded_at_time_to=${until}&limit=500`;
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(res.status);
      const rows = (await res.json()).sort((a, b) => b.recorded_at_time.localeCompare(a.recorded_at_time));
      const latest = new Map();
      for (const r of rows) {
        if (Math.abs(new Date(r.recorded_at_time) - Date.now()) > 3600e3) continue; // feed sometimes carries bogus far-future rows
        if (!latest.has(r.siri_ride__id)) latest.set(r.siri_ride__id, r);
      }
      const trips = new Map();
      for (const r of latest.values())
        addTrip(trips, gpsTrip(dir, ilSeconds(new Date(r.siri_ride__scheduled_start_time)), ilSeconds(new Date(r.recorded_at_time)), r.lat, r.lon), r.siri_ride__id);
      state.gps.set(ref, { trips, at: Date.now(), error: false, src: "archive" });
    } catch (e) {
      const prev = state.gps.get(ref);
      state.gps.set(ref, { trips: prev ? prev.trips : new Map(), at: prev ? prev.at : 0, error: true });
    }
  }
  // Never stack a new poll on one still running (Stride can take close to a minute).
  let polling = null;
  async function pollAll() {
    const dirs = [...new Set(mapLines().map(id => dirOf(lineById(id))).concat(alertDirs()))];
    const v = cur(), extra = [];
    if (v && v.v === "line" && viewLine()) { const mi = mineIdx(viewLine()); if (mi != null) extra.push(String(dirOf(viewLine()).stops[mi][0])); }
    if (v && v.v === "trip" && v.code) extra.push(v.code);
    const tgt = alertsOn() && store.get("alertFor", null);
    if (tgt && tgt.code) extra.push(tgt.code);
    if (!dirs.length && !extra.length) return;
    if (RELAY) {
      try { return await pollRelay(dirs, extra); } catch (e) { /* relay down: fall back to the archive */ }
    }
    await Promise.all(dirs.map(pollOne));
  }
  const pollGps = () => DEMO || shabbatOn ? Promise.resolve() : polling || (polling = pollAll().finally(() => { polling = null; }));

  // ---------- Device location (only when the user asks for it) ----------
  let watchId = null;
  function syncGeoWatch() {
    const v = cur(), want = (planOpen() && state.loc.how === "gps") || (v && v.v === "go" && !v.from);
    if (want && watchId == null && navigator.geolocation) {
      watchId = navigator.geolocation.watchPosition(
        p => { state.gpsPos = [p.coords.latitude, p.coords.longitude]; nearLL = state.gpsPos; nearAt = Date.now(); drawMe(); },
        () => { toast("לא הצלחנו לזהות מיקום — אפשר לבחור על המפה"); },
        { enableHighAccuracy: true, maximumAge: 30000, timeout: 20000 });
    } else if (!want && watchId != null) {
      navigator.geolocation.clearWatch(watchId);
      watchId = null;
      state.gpsPos = null;
    }
    drawMe();
  }

  // ---------- Map ----------
  maplibregl.setRTLTextPlugin("https://unpkg.com/@mapbox/mapbox-gl-rtl-text@0.3.0/dist/mapbox-gl-rtl-text.js", true);
  const map = L.map("map", { zoomControl: false, attributionControl: true, zoomSnap: 0.25 }).setView([32.808, 35.092], 14);
  const base = L.maplibreGL({
    style: "https://tiles.openfreemap.org/styles/positron",
    attribution: '<a href="https://openfreemap.org">OpenFreeMap</a> &copy; <a href="https://www.openstreetmap.org/copyright">OSM</a> · נתונים: משרד התחבורה דרך <a href="https://open-bus-stride-api.hasadna.org.il/docs">Open Bus</a>'
  }).addTo(map);
  map.attributionControl.setPrefix(false);
  map.createPane("buses").style.zIndex = 700;
  // Hebrew street names (again after every style change, e.g. the night map).
  const glMap = base.getMaplibreMap();
  const hebLabels = () => {
    try {
      glMap.getStyle().layers.forEach(l => {
        if (l.layout && l.layout["text-field"]) glMap.setLayoutProperty(l.id, "text-field", ["coalesce", ["get", "name:he"], ["get", "name"]]);
      });
    } catch (e) { /* style still loading */ }
  };
  glMap.on("style.load", hebLabels);
  glMap.once("load", hebLabels);

  // ---------- Night mode: dark colours and a dark map after sunset (or always / never, by choice) ----------
  const STYLE_DAY = "https://tiles.openfreemap.org/styles/positron", STYLE_NIGHT = "https://tiles.openfreemap.org/styles/dark";
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  let mapStyle = STYLE_DAY;
  function isNight() {
    const p = store.get("pref.theme", "auto");
    if (p !== "auto") return p === "dark";
    const t = DEMO ? state.simT : nowIL(), sun = sunTimes(ilToday());
    return t > sun.set + 1200 || t < sun.rise;
  }
  // V2 design: the chosen theme decides colours and map style.
  const uiTheme = () => (store.get("pref.uiTheme", "midnight") === "clean" ? "clean" : "midnight");
  function applyTheme() {
    const night = V2 ? uiTheme() === "midnight" : isNight();
    if (V2) document.documentElement.dataset.uitheme = uiTheme();
    document.documentElement.classList.toggle("night", night);
    if (metaTheme) metaTheme.content = night ? "#0b1120" : "#03132d";
    const want = night ? STYLE_NIGHT : STYLE_DAY;
    if (want !== mapStyle) { mapStyle = want; try { glMap.setStyle(want); } catch (e) {} }
  }

  const root = document.documentElement;
  const DENSITY = { normal: 1, compact: .87, mini: .75 };
  const uiScale = () => {
    const p = store.get("pref.density", "auto");
    return p === "auto" ? (Math.min(innerWidth, innerHeight) < 500 ? DENSITY.compact : 1) : DENSITY[p] || 1;
  };
  function applyDensity() {
    root.style.setProperty("--ui", uiScale());
    updateZoomClasses();
  }
  function updateZoomClasses() {
    const z = map.getZoom(), c = map.getContainer();
    c.classList.toggle("hide-labels", z < 16);
    c.classList.toggle("hide-arrows", z < 14.5);
    c.style.setProperty("--vs", (Math.max(.6, Math.min(1.3, Math.pow(2, (z - 16) * .55))) * uiScale()).toFixed(2));
  }
  map.on("zoomend", updateZoomClasses);

  const routes = new Map();     // lineId -> map layers
  const vehicles = new Map();   // `${lineId}|${dep}` -> { marker, ghost, hdg }
  const vehLayer = L.layerGroup().addTo(map);
  const meLayer = L.layerGroup().addTo(map);

  function buildRoutes() {
    routes.forEach(r => map.removeLayer(r.layer));
    routes.clear();
    vehLayer.clearLayers();
    vehicles.clear();
    for (const id of mapLines()) {
      const line = lineById(id), dir = dirOf(line), color = line.color, primary = true;
      const layer = L.layerGroup();
      const w = primary ? 1 : .7;
      L.polyline(dir.shape, { color, weight: 18 * w, opacity: .12, lineCap: "round", lineJoin: "round", interactive: false }).addTo(layer);
      L.polyline(dir.shape, { color: "#fff", weight: 11 * w, lineCap: "round", lineJoin: "round", interactive: false }).addTo(layer);
      const passedLine = L.polyline([], { color: "#94a3b8", weight: 6 * w, lineCap: "round", lineJoin: "round", interactive: false }).addTo(layer);
      const aheadLine = L.polyline(dir.shape, { color, weight: 6 * w, opacity: primary ? 1 : .75, lineCap: "round", lineJoin: "round", interactive: false }).addTo(layer);
      const trail = primary ? [.1, .2, .32, .5].map(o => L.polyline([], { color, weight: 12, opacity: o, lineCap: "butt", interactive: false }).addTo(layer)) : [];
      const gpsLink = L.polyline([], { color: "#16a34a", weight: 3, dashArray: "2 7", lineCap: "round", interactive: false }).addTo(layer);
      const arrows = [];
      if (primary) {
        for (let d = 200; d < dir.total - 80; d += 450) {
          const p = pointAt(dir, d);
          const m = L.marker(p.ll, {
            interactive: false, keyboard: false,
            icon: L.divIcon({ className: "", iconSize: [14, 14], html: `<div class="dir-arrow" style="transform:rotate(${headingAt(dir, d)}deg)"></div>` })
          }).addTo(layer);
          arrows.push({ d, m });
        }
      }
      const signs = dir.stops.map((s, i) => primary
        ? L.marker(stopLL(s), {
            riseOnHover: true,
            icon: L.divIcon({
              className: "sg-icon", iconSize: [220, 120], iconAnchor: [110, 112],
              html: `<div class="sg" style="--c:${color};--i:${Math.min(i, 20)}">
                <div class="sg-tag"><span class="sg-tag-ic"></span><span class="sg-tag-tx"><small></small><b>${s[1]}</b></span></div>
                <div class="sg-panel"><i class="sg-strip">${BUS_SVG}<em>${line.id}</em></i><span class="sg-led"></span></div>
                <i class="sg-pole"></i><i class="sg-base"></i>
              </div>`
            })
          })
          .bindTooltip(s[1], { permanent: true, direction: "top", offset: [0, -58], className: "stop-label" })
          .on("click", () => onStopClick(line, i))
          .addTo(layer)
        : L.circleMarker(stopLL(s), { radius: 4, color, weight: 2.5, fillColor: "#fff", fillOpacity: 1 })
          .bindTooltip(`${line.id} · ${s[1]}`, { direction: "top", className: "stop-label" })
          .on("click", () => onStopClick(line, i))
          .addTo(layer));
      const nextRing = primary ? L.marker(stopLL(dir.stops[0]), {
        interactive: false, keyboard: false, zIndexOffset: -100,
        icon: L.divIcon({ className: "", iconSize: [60, 60], html: `<div class="next-ring-wrap"><div class="next-ring" style="--c:${color}"></div></div>` })
      }).addTo(layer) : null;
      layer.addTo(map);
      routes.set(id, { layer, passedLine, aheadLine, trail, arrows, signs, nextRing, gpsLink, primary, color });
    }
  }

  function drawMe() {
    meLayer.clearLayers();
    if (!planOpen()) return;
    const p = myPoint();
    if (!p) return;
    const home = state.loc.how === "point";
    L.marker(p, {
      interactive: false, keyboard: false, zIndexOffset: 900,
      icon: L.divIcon({ className: "", iconSize: [40, 40], html: home ? `<div class="me-home">${HOME_SVG}</div>` : `<div class="me-dot"></div>` })
    }).addTo(meLayer);
  }

  function paintSigns(line, d, t) {
    const r = routes.get(line.id);
    if (!r || !r.primary) return;
    const dir = dirOf(line), mi = d.mi, ci = null;
    const trip = cur().v === "trip" ? d.trip : null;
    const nextAny = j => { let best = Infinity; for (const x of d.trips) { const e = etaAt(dir, x, j, t); if (e > -20 && e < best) best = e; } return best; };
    r.signs.forEach((m, i) => {
      const el = m.getElement();
      if (!el) return;
      const planView = !!trip;
      const gone = planView && trip.phase !== "waiting" && i <= trip.lastIdx && i !== trip.atIdx;
      const here = planView ? trip.atIdx === i : d.trips.some(x => isActive(x) && x.atIdx === i);
      const eta = i === mi && d.trip ? arrival(dir, d.trip, i, t).eta : planView ? etaAt(dir, trip, i, t) : nextAny(i);
      el.classList.toggle("gone", !!gone);
      el.classList.toggle("next", planView && i === trip.nextIdx && trip.phase !== "done");
      el.classList.toggle("here", !!here);
      el.classList.toggle("soon", !gone && !here && eta < 45);
      const led = gone ? "" : here ? "●●●" : !isFinite(eta) ? "—" : eta < 45 ? "מגיע" : eta > 5940 ? fmtClock(t + eta) : mins(eta) + "′";
      const ledEl = el.querySelector(".sg-led");
      if (ledEl.textContent !== led) ledEl.textContent = led;
      const kind = i === mi ? "mine" : i === ci ? "catch" : "";
      if (el.dataset.kind !== kind) {
        el.dataset.kind = kind;
        el.classList.toggle("is-mine", kind === "mine");
        el.classList.toggle("is-catch", kind === "catch");
        m.setZIndexOffset(kind ? 800 : 0);
        el.querySelector(".sg-tag-ic").innerHTML = kind === "catch" ? CAR_SVG : PERSON_SVG;
        el.querySelector(".sg-tag-tx small").textContent = kind === "catch" ? "תפסו כאן ברכב" : "התחנה שלך";
        const tip = m.getTooltip().getElement();
        if (tip) tip.style.visibility = kind ? "hidden" : "";
      }
    });
  }

  // ---------- Sheet & layout ----------
  const sheet = document.getElementById("sheet");
  const grab = document.getElementById("sheetGrab");
  const body = document.getElementById("sheetBody");
  const heroBox = document.getElementById("mineCards");
  // Side panel on wide screens and on phones turned sideways, unless the user picked a position.
  const sideMQ = matchMedia("(min-width: 900px), (orientation: landscape) and (max-height: 560px)");
  const isSide = () => root.classList.contains("is-side");
  function applyLayout() {
    const p = store.get("pref.layout", "auto");
    const side = p === "auto" ? (sideMQ.matches ? "right" : null) : p === "bottom" ? null : p;
    root.classList.toggle("is-side", !!side);
    root.classList.toggle("side-left", side === "left");
  }
  // Side panel: drag its edge to resize, or hide it for a bigger map (remembered per screen size).
  const panelEdge = document.getElementById("panelEdge");
  const panelShow = document.getElementById("panelShow");
  const panelKey = () => "panel.w." + (window.innerWidth >= 900 ? "wide" : "small");
  const panelHidden = () => isSide() && root.classList.contains("panel-hidden");
  function applyPanel() {
    const hidden = isSide() && store.get("panel.hidden", false);
    root.classList.toggle("panel-hidden", hidden);
    panelShow.hidden = !hidden;
    const w = store.get(panelKey(), null);
    if (w && isSide()) root.style.setProperty("--panel-w", Math.min(w, window.innerWidth * 0.7) + "px");
    else root.style.removeProperty("--panel-w");
  }
  function setPanelHidden(h) {
    store.set("panel.hidden", h);
    applyPanel();
    setTimeout(() => { map.invalidateSize(); fitVisible(false); }, 60);
  }
  document.getElementById("panelHide").addEventListener("click", () => setPanelHidden(true));
  panelShow.addEventListener("click", () => setPanelHidden(false));
  (function setupPanelResize() {
    let raw = null;
    const widthAt = x => root.classList.contains("side-left") ? x - 12 : window.innerWidth - x - 12;
    panelEdge.addEventListener("pointerdown", e => {
      raw = widthAt(e.clientX);
      panelEdge.classList.add("dragging"); panelEdge.setPointerCapture(e.pointerId);
    });
    panelEdge.addEventListener("pointermove", e => {
      if (raw == null) return;
      raw = widthAt(e.clientX);
      const ui = parseFloat(getComputedStyle(root).getPropertyValue("--ui")) || 1;
      root.style.setProperty("--panel-w", Math.max(280, Math.min(window.innerWidth * 0.7, raw)) / ui + "px");
    });
    const end = () => {
      if (raw == null) return;
      panelEdge.classList.remove("dragging");
      const ui = parseFloat(getComputedStyle(root).getPropertyValue("--ui")) || 1;
      if (raw < 180) setPanelHidden(true); // dragged almost shut: hide it
      else { store.set(panelKey(), Math.round(Math.max(280, Math.min(window.innerWidth * 0.7, raw)) / ui)); applyPanel(); }
      raw = null;
      setTimeout(() => { map.invalidateSize(); fitVisible(false); }, 60);
    };
    panelEdge.addEventListener("pointerup", end);
    panelEdge.addEventListener("pointercancel", end);
  })();
  applyLayout();
  applyPanel();
  applyDensity();
  let snap = 1; // grip only, summary, half, full

  function snapHeights() {
    const vh = window.innerHeight - (V2 ? 68 : 0); // V2: the sheet stands above the bottom navigation
    return [36, Math.min(grab.getBoundingClientRect().height + 4, vh * 0.5), vh * 0.5, vh * 0.88];
  }
  function applySheet(h) {
    sheet.classList.toggle("sheet-grip-only", !isSide() && h == null && snap === 0);
    if (h == null) h = snapHeights()[snap];
    root.style.setProperty("--sheet-h", h + "px");
    document.body.classList.toggle("sheet-tall", !isSide() && h > window.innerHeight * 0.6);
  }
  function mapPadding() {
    if (isSide()) {
      const w = panelHidden() ? 60 : sheet.getBoundingClientRect().width + 36;
      return root.classList.contains("side-left") ? { tl: [w, 76], br: [60, 30] } : { tl: [60, 76], br: [w, 30] };
    }
    const h = parseFloat(getComputedStyle(root).getPropertyValue("--sheet-h")) || 200;
    return { tl: [90, 100], br: [90, h + 30] };
  }
  let decisions = new Map();
  function fitVisible(focus, fly) {
    const v = cur(), b = L.latLngBounds([]), line = viewLine();
    if (!v) return;
    if (v.v === "route" || v.v === "go") { // from, to and the chosen way
      const from = v.v === "route" ? routeFrom(v) : (v.from ? v.from.ll : nearLL);
      const pts = [v.to.ll].concat(from ? [from] : []);
      const o = v.v === "route" ? (v.opts || []).find(x => optKey(x) === v.sel) : v.opt;
      if (o) o.legs.forEach(l => { pts.push(stopLL(l.dir.stops[l.i])); pts.push(stopLL(l.dir.stops[l.j])); });
      const mp = mapPadding(), opt = { paddingTopLeft: mp.tl, paddingBottomRight: mp.br, maxZoom: 16.5 }, bb = L.latLngBounds(pts);
      if (fly && !calm.matches) map.flyToBounds(bb, Object.assign(opt, { duration: 0.7 })); else map.fitBounds(bb, opt);
      return;
    }
    if ((v.v === "home" || v.v === "map") && !state.pickMap && nearLL) { // me and the stops around me
      const pts = [nearLL].concat(nearStops(5).map(x => x.st.ll));
      const mp = mapPadding(), opt = { paddingTopLeft: mp.tl, paddingBottomRight: mp.br, maxZoom: 17 };
      if (fly && !calm.matches) map.flyToBounds(L.latLngBounds(pts), Object.assign(opt, { duration: 0.7 })); else map.fitBounds(L.latLngBounds(pts), opt);
      return;
    }
    if (line) {
      const dir = dirOf(line), d = decisions.get(line.id);
      if (focus && d) {
        if (d.mi != null) b.extend(stopLL(dir.stops[d.mi]));
        if (d.trip && d.trip.phase !== "done") b.extend(pointAt(dir, d.trip.d).ll);
        const me = planOpen() && myPoint();
        if (me && d.mi != null && dist(me, stopLL(dir.stops[d.mi])) < 5000) b.extend(me);
      }
      if (!b.isValid() || (v.v === "line" && d && d.mi == null)) dir.shape.forEach(c => b.extend(c));
    } else if (v.v === "stop" || v.v === "trip") {
      const st = STOPS.get(v.code);
      if (st) {
        b.extend(st.ll);
        const list = (arrivalsAt(v.code) || []).filter(a => v.v === "stop" ? !v.filter.length || v.filter.includes(a.v.line_name) : a.v.trip === v.journey);
        list.slice(0, 3).forEach(a => { if (a.v.lat != null && (v.v === "trip" || dist(st.ll, [a.v.lat, a.v.lon]) < 4000)) b.extend([a.v.lat, a.v.lon]); });
      }
    } else for (const st of STOPS.values()) b.extend(st.ll);
    if (!b.isValid()) return;
    const p = mapPadding();
    const box = b.getNorthEast().distanceTo(b.getSouthWest()) < 300 ? b.getCenter().toBounds(600) : b;
    const opt = { paddingTopLeft: p.tl, paddingBottomRight: p.br, maxZoom: 16.5 };
    if (fly && !calm.matches) map.flyToBounds(box, Object.assign(opt, { duration: 0.8 }));
    else map.fitBounds(box, opt);
  }
  function scrollToBus() {
    const sc = isSide() ? sheet : body, chip = body.querySelector(".tl-bus");
    if (chip) sc.scrollTo({ top: chip.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - sc.clientHeight / 3, behavior: "smooth" });
  }

  (function setupDrag() {
    let startY = 0, startH = 0, dragging = false;
    grab.addEventListener("pointerdown", e => {
      if (isSide() || e.target.closest("a,button,input")) return;
      dragging = true; startY = e.clientY; startH = snapHeights()[snap];
      sheet.classList.add("dragging"); grab.setPointerCapture(e.pointerId);
    });
    grab.addEventListener("pointermove", e => {
      if (!dragging) return;
      const hs = snapHeights();
      applySheet(Math.max(hs[0], Math.min(hs[3], startH + startY - e.clientY)));
    });
    const end = e => {
      if (!dragging) return;
      dragging = false; sheet.classList.remove("dragging");
      const moved = startY - e.clientY;
      if (Math.abs(moved) < 6) snap = snap === 3 ? 2 : 3;
      else {
        const h = startH + moved, hs = snapHeights();
        snap = Math.max(1, hs.reduce((best, v, i) => Math.abs(v - h) < Math.abs(hs[best] - h) ? i : best, 0));
      }
      applySheet();
      if (snap > 1) scrollToBus();
    };
    grab.addEventListener("pointerup", end);
    grab.addEventListener("pointercancel", end);

    // Like map apps: swipe down on the list (when it is scrolled to the top) lowers the sheet; swipe up raises it.
    // The list may first scroll back to its top; the same swipe then carries on and lowers the sheet.
    let tY = null, lastY = 0, tH = 0, tDrag = false;
    body.addEventListener("touchstart", e => {
      if (isSide() || e.touches.length !== 1) { tY = null; return; }
      tY = lastY = e.touches[0].clientY; tH = snapHeights()[snap]; tDrag = false;
    }, { passive: true });
    body.addEventListener("touchmove", e => {
      if (tY == null) return;
      const y = e.touches[0].clientY;
      if (!tDrag) {
        const down = y > lastY, dy = y - tY;
        if (down && body.scrollTop <= 0 && dy > 6) { tDrag = true; tY = y; }
        else if (!down && snap < 3 && dy < -8) { tDrag = true; tY = y; }
        else { lastY = y; return; }
        sheet.classList.add("dragging");
      }
      e.preventDefault();
      lastY = y;
      const hs = snapHeights();
      applySheet(Math.max(hs[0], Math.min(hs[3], tH - (y - tY))));
    }, { passive: false });
    const tEnd = () => {
      if (tY == null || !tDrag) { tY = null; return; }
      sheet.classList.remove("dragging");
      const moved = tY - lastY, h = tH + moved, hs = snapHeights();
      let next = hs.reduce((best, v, i) => Math.abs(v - h) < Math.abs(hs[best] - h) ? i : best, 0);
      if (next === snap && Math.abs(moved) > 50) next = Math.min(3, snap + (moved > 0 ? 1 : -1));
      next = Math.max(1, next);
      snap = next; tY = null; tDrag = false;
      applySheet();
    };
    body.addEventListener("touchend", tEnd);
    body.addEventListener("touchcancel", tEnd);
  })();

  // ---------- Screens ----------
  // Home: find a stop (or jump to "חיפוש קו"). Stop: what arrives here. Lines: pick a line + direction.
  // Line: where its buses are and when the next one reaches my stop. Trip: one specific bus at one stop.
  const nav = [];
  let pushed = 0; // history entries we added, so the phone's back button walks back through the screens
  const cur = () => nav[nav.length - 1];
  function go(view, how = "push") {
    if (how === "reset") nav.length = 0;
    else if (how === "replace" && nav.length) nav.pop();
    nav.push(view);
    if (how === "push" && nav.length > 1) { try { history.pushState({ ka: 1 }, ""); pushed++; } catch (e) { /* ignore */ } }
    enterView();
  }
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let booted = false;
  function back() {
    if (nav.length < 2) return;
    if (pushed > 0) { history.back(); return; } // popstate does the rest
    nav.pop(); enterView();
  }
  addEventListener("popstate", e => {
    // V2: only steps that land inside the Map screen belong to this stack; app-v2.js handles the other screens.
    if (V2 && !(window.KA_V2 && window.KA_V2.tab === "map" && e.state && (e.state.ka || e.state.v2tab === "map"))) return;
    if (pushed > 0) pushed--;
    if (nav.length > 1) { nav.pop(); enterView(); }
  });
  const viewLine = () => { const v = cur(); return v && (v.v === "line" || v.v === "trip") && v.id ? lineById(v.id) : null; };
  const mapLines = () => { const l = viewLine(); return l ? [l.id] : []; };
  const planOpen = () => { const v = cur(); return !!(v && v.v === "trip" && v.plan); };
  const SNAP = { home: 2, route: 2, go: 2, stop: 2, lines: 3, line: 2, trip: 2, map: 1 };

  function enterView() {
    const v = cur();
    try {
      displayView(v);
    } catch (error) {
      console.error("Could not open screen", v.v, error);
      builtFor = null;
      screenAC.abort();
      heroBox.replaceChildren();
      body.replaceChildren();
      viewHead(v.to ? esc(v.to.name) : "פתיחת המסך", "");
      const message = document.createElement("div");
      message.className = "bh is-empty";
      message.innerHTML = '<b>המסך לא נטען</b><button type="button" class="btn">ניסיון נוסף</button>';
      message.querySelector("button").addEventListener("click", enterView);
      body.appendChild(message);
      if (!isSide()) { snap = 2; applySheet(); }
    }
  }
  function displayView(v) {
    closeSettings();
    state.picking = false;
    state.pickMap = false;
    if (state.follow) { state.follow = false; syncFollow(); }
    if (viewLine()) {
      state.primary = v.id; state.dir = v.dir;
      store.set("primary", v.id); store.set("dir", v.dir);
    }
    root.dataset.view = v.v;
    extraSig = "";
    buildSheet();
    body.scrollTop = 0;
    sheet.scrollTop = 0;
    if (!isSide()) { snap = SNAP[v.v]; applySheet(); }
    busLayer.clearLayers();
    syncGeoWatch();
    buildRoutes();
    buildStopsLayer();
    renderSlow();
    requestAnimationFrame(() => fitVisible(true, booted));
    // Once the first live answer for this screen arrives, frame the bus and the stop together.
    pollGps().then(() => { renderSlow(); if (cur() === v && !v.fitted && (v.v === "trip" || v.v === "line")) { v.fitted = true; fitVisible(true, true); } });
    pollBoard(true);
  }

  // ---------- Map: all stops (to pick one), the chosen stop and buses heading to it ----------
  const stopsLayer = L.layerGroup().addTo(map);
  const extraLayer = L.layerGroup().addTo(map);
  function buildStopsLayer() {
    stopsLayer.clearLayers();
    const v = cur();
    if (v.v !== "home" && v.v !== "stop" && v.v !== "map") return;
    const big = state.pickMap;
    for (const st of STOPS.values()) {
      if (v.v === "stop" && st.code === v.code) continue;
      if (v.v === "home" && !big && (!nearLL || L.latLng(st.ll).distanceTo(nearLL) > 700)) continue; // only the stops around me
      L.circleMarker(st.ll, { radius: big ? 8 : v.v === "map" ? 4.5 : 5.5, color: "#334155", weight: big ? 3 : 2, fillColor: "#fff", fillOpacity: v.v === "stop" ? .3 : 1, opacity: v.v === "stop" ? .3 : 1 })
        .bindTooltip(st.name, { direction: "top", className: "stop-label" })
        .on("click", () => openStop(st.code))
        .addTo(stopsLayer);
    }
  }
  let extraSig = "";
  function renderExtra(now) {
    const v = cur();
    if (v.v === "home") { renderHomeMap(now); return; }
    if (v.v === "route" || v.v === "go") return; // they draw their own map
    let pin = null, items = [];
    if (v.v === "stop") {
      pin = STOPS.get(v.code);
      items = (arrivalsAt(v.code, now) || []).filter(a => !v.filter.length || v.filter.includes(a.v.line_name)).slice(0, 8);
    } else if (v.v === "trip" && !viewLine()) {
      pin = STOPS.get(v.code);
      items = (arrivalsAt(v.code, now) || []).filter(a => a.v.trip === v.journey);
    }
    items = items.filter(a => a.v.lat != null && a.age != null && a.age < GPS_STALE);
    const sig = JSON.stringify([pin && pin.code, items.map(a => [a.v.trip, a.v.lat, a.v.lon, a.fresh])]);
    if (sig === extraSig) return;
    extraSig = sig;
    extraLayer.clearLayers();
    if (pin) L.marker(pin.ll, {
      interactive: false, keyboard: false, zIndexOffset: 600,
      icon: L.divIcon({ className: "", iconSize: [40, 48], iconAnchor: [20, 46], html: `<div class="stop-pin">${BUS_SVG}</div>` })
    }).addTo(extraLayer);
    for (const a of items) {
      const r = REF.get(String(a.v.line)), c = visitColor(a.v);
      // The road the bus still has to drive to this stop (only for lines whose route we have).
      const dir = r && r.line.dirs[r.dirKey], si = dir ? dir.stops.findIndex(s => String(s[0]) === pin.code) : -1;
      if (si > 0) {
        const d0 = project(dir, a.v.lat, a.v.lon), d1 = dir.stopD[si];
        if (d1 > d0 + 30) L.polyline(sliceRoute(dir, d0, d1), { color: c, weight: 5, opacity: .85, dashArray: "2 9", lineCap: "round", interactive: false }).addTo(extraLayer);
      }
      L.marker([a.v.lat, a.v.lon], {
        pane: "buses", keyboard: false,
        icon: L.divIcon({ className: "", iconSize: [54, 30], iconAnchor: [27, 15], html: `<div class="xb${a.fresh ? "" : " old"}" style="--c:${c}">${BUS_SVG}<b>${esc(a.v.line_name)}</b></div>` })
      }).on("click", () => openTripFromVisit(v.code, a.v)).addTo(extraLayer);
    }
  }

  // ---------- Opening things ----------
  // V2: leave the Map screen for another screen, and keep a clean map context for the next visit.
  function leaveMapTo(tab, opts) {
    go({ v: "map" }, "reset");
    if (window.KA_V2) window.KA_V2.show(tab, opts);
  }
  function openStop(code) {
    code = String(code);
    state.stop = code;
    store.set("stop", code);
    store.set("recentStops", [code].concat(store.get("recentStops", []).filter(c => c !== code)).slice(0, 5));
    const v = cur();
    go({ v: "stop", code, filter: [] }, !v || v.v === "home" ? "reset" : "push"); // from the V2 "map" card: push, so back returns to it
  }
  function openTripFromVisit(code, vis) {
    const r = REF.get(String(vis.line));
    const view = { v: "trip", code: String(code), journey: vis.trip, dep: ilSeconds(parseTs(vis.departed)), ref: String(vis.line), name: vis.line_name, dest: vis.dest, plan: false };
    if (r) Object.assign(view, { id: r.line.id, dir: r.dirKey });
    go(view);
  }
  function openTripFromBus(line, trip) {
    const v = cur(), dir = dirOf(line);
    const mi = v.v === "trip" ? tripMi(line, v) : mineIdx(line);
    const view = {
      v: "trip", id: line.id, dir: state.dir, ref: String(dir.line_ref), name: line.id, dest: shortName(dir.to),
      code: mi != null ? String(dir.stops[mi][0]) : null, key: trip.key, journey: trip.gps ? trip.gps.id.split("|")[0] : null, dep: trip.dep, plan: v.v === "trip" && v.plan
    };
    go(view, v.v === "trip" ? "replace" : "push");
  }
  const tripMi = (line, v) => {
    if (v.code == null) return null;
    const i = dirOf(line).stops.findIndex(s => String(s[0]) === v.code);
    return i < 0 ? null : i;
  };

  // ---------- Arrivals: one prediction per trip and stop, used on every screen ----------
  const KIND_TAG = { live: "", est: "הערכה", sched: "לפי לוח זמנים" };
  const fmtArr = s => s < 60 ? "מגיע עכשיו" : s < 5400 ? `בעוד ${mins(s)} דק׳` : `ב-${fmtClock(T() + s)}`;
  const tagHtml = kind => kind === "live" ? `<i class="live-dot" title="זמן אמת"></i>` : `<em class="tag">${KIND_TAG[kind]}</em>`;
  function arrivalsAt(code, now = Date.now()) {
    const c = stopCache.get(String(code));
    if (!c || !c.visits) return null;
    const st = STOPS.get(String(code)), seen = new Set(), list = [];
    for (const v of c.visits) {
      const eta = (parseTs(v.eta).getTime() + clockSkew - now) / 1000;
      if (!Number.isFinite(eta) || eta < -30 || seen.has(v.trip) || (st && v.dest === st.name)) continue; // gone, duplicate, or ends here
      seen.add(v.trip);
      const fix = v.lat != null ? parseTs(v.fix).getTime() + clockSkew : null;
      const age = fix != null ? Math.max(0, (now - fix) / 1000) : null;
      list.push({ v, eta, age, fresh: age != null && age < GPS_FRESH });
    }
    return list.sort((a, b) => a.eta - b.eta);
  }
  // The Ministry's prediction for this trip at this stop when it lists it; otherwise our own estimate.
  function matchVisit(list, dir, trip) {
    if (!list) return null;
    const ref = String(dir.line_ref), j = trip.gps ? trip.gps.id.split("|")[0] : null;
    let best = null, bd = 241;
    for (const a of list) {
      if (String(a.v.line) !== ref) continue;
      if (j) { if (a.v.trip === j) return a; continue; }
      const dd = Math.abs(ilSeconds(parseTs(a.v.departed)) - trip.dep);
      if (dd < bd) { bd = dd; best = a; }
    }
    return best;
  }
  function arrival(dir, trip, j, t) {
    const a = matchVisit(arrivalsAt(dir.stops[j][0]), dir, trip);
    if (a) return { eta: a.eta, kind: a.fresh || trip.fresh ? "live" : "sched" };
    return { eta: etaAt(dir, trip, j, t), kind: trip.gps ? "est" : "sched" };
  }
  // The next bus that will reach stop mi (a bus that already passed it doesn't count, even if it is closest).
  function nextAt(dir, trips, mi, t) {
    let best = null;
    for (const x of trips) {
      if (x.phase === "done" || etaAt(dir, x, mi, t) < -300) continue;
      const a = arrival(dir, x, mi, t);
      if (a.eta < -30) continue;
      const score = a.eta + (x.unseen ? 1800 : 0);
      if (!best || score < best.score) best = { x, score };
    }
    return best ? best.x : null;
  }
  function resolveTrip(trips, v) {
    if (v.key) { const x = trips.find(x => x.key === v.key); if (x) return x; }
    if (v.journey) {
      const x = trips.find(x => x.gps && x.gps.id.split("|")[0] === v.journey);
      if (x) { v.key = x.key; return x; }
    }
    if (v.dep != null) {
      let best = null, bd = 241;
      for (const x of trips) {
        if (x.gps && v.journey) continue;
        const dd = Math.abs(x.dep - v.dep);
        if (dd < bd) { bd = dd; best = x; }
      }
      if (best) { v.key = best.key; return best; }
    }
    return null;
  }
  // What the map and the panel focus on for this line right now.
  function focusFor(line, t) {
    const dir = dirOf(line), trips = tripsFor(dir, t), v = cur();
    const mi = v.v === "trip" ? tripMi(line, v) : mineIdx(line);
    const trip = v.v === "trip" ? resolveTrip(trips, v) : mi != null ? nextAt(dir, trips, mi, t) : null;
    return { trips, trip, mi };
  }

  // ---------- Panel content ----------
  let rows = [], chips = [], passedToggle = null;
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const setHtml = (el, html) => { if (el && el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; } };

  // Listeners a screen puts on the shared panel are dropped when the next screen is built.
  let screenAC = new AbortController();
  let builtFor = null; // the screen the panel currently shows (a screen change may still be animating in)
  const on = (el, ev, fn, opt) => el.addEventListener(ev, fn, Object.assign({ signal: screenAC.signal }, opt));
  function buildSheet() {
    screenAC.abort(); screenAC = new AbortController();
    builtFor = cur();
    heroBox.innerHTML = "";
    body.innerHTML = "";
    rows = []; chips = []; passedToggle = null;
    const v = cur(), line = viewLine();
    root.style.setProperty("--line-c", line ? line.color : "#0f172a");
    ({ home: buildHome, route: buildRoute, go: buildGo, stop: buildStop, lines: buildLines, line: buildLine, trip: buildTrip, map: buildMapIdle })[v.v](v);
    if (V2) { v2Icons(heroBox); v2Icons(body); }
    requestAnimationFrame(() => applySheet());
  }
  function viewHead(title, sub, end = "") {
    const h = document.createElement("div");
    h.className = "vh";
    h.innerHTML = `${nav.length > 1 ? `<button class="vh-back" aria-label="חזרה">${BACK_SVG}</button>` : ""}
      <div class="vh-tx"><div class="vh-title">${title}</div>${sub ? `<div class="vh-sub">${sub}</div>` : ""}</div>${end}`;
    const b = h.querySelector(".vh-back");
    if (b) b.addEventListener("click", back);
    heroBox.appendChild(h);
    return h;
  }
  // ---------- My stops (shortcuts on the first screen; swipe between them on the board) ----------
  const FAV_KINDS = { home: ["🏠", "הבית"], work: ["💼", "העבודה"], star: ["⭐", ""] };
  const favs = () => store.get("favStops", []).filter(f => STOPS.has(String(f.code)));
  const favOf = code => favs().find(f => f.code === code);
  function setFav(code, kind) {
    let list = favs().filter(f => f.code !== code);
    if (kind && kind !== "star") list = list.filter(f => f.kind !== kind); // one home, one work
    if (kind) list.push({ code, kind });
    const order = { home: 0, work: 1, star: 2 };
    list.sort((a, b) => order[a.kind] - order[b.kind]);
    store.set("favStops", list);
  }
  const favLabel = f => FAV_KINDS[f.kind][1] || STOPS.get(f.code).name;
  // Next bus at a stop by the timetable alone (for quiet times, when the live feed lists nothing).
  function schedNext(code, t) {
    const st = STOPS.get(code);
    let best = null;
    if (!st) return null;
    for (const x of st.serves) {
      if (x.last) continue;
      const dir = x.line.dirs[x.dirKey], off = dir.off[x.i];
      const dep = dir.departures.find(d => d + off > t + 60);
      if (dep != null && (!best || dep + off < best.at)) best = { line: x.line, at: dep + off, to: x.to };
    }
    return best;
  }
  function schedUpcoming(code, t, n = 5) {
    const st = STOPS.get(code), out = [];
    if (!st) return out;
    for (const x of st.serves) {
      if (x.last) continue;
      const dir = x.line.dirs[x.dirKey], off = dir.off[x.i];
      for (const d of dir.departures) {
        const at = d + off;
        if (at > t + 60 && at < t + 3 * 3600) out.push({ line: x.line, dirKey: x.dirKey, at, to: x.to });
      }
    }
    return out.sort((a, b) => a.at - b.at).slice(0, n);
  }
  const quietText = (code, t) => {
    const n = schedNext(code, t);
    return n ? `האוטובוס הבא לפי לוח הזמנים: <b style="color:${n.line.color}">${n.line.id}</b> ב-${fmtClock(n.at)}` : "אין עוד נסיעות היום לפי לוח הזמנים";
  };

  // =====================================================================================================
  // "איך מגיעים ל...?" — the app's main question.
  //   home  ("לאן?")        : pick a destination (search, my places, popular places); "I'm at a stop" card.
  //   route ("איך מגיעים") : up to 3 ways, each "leave in N min · walk → line → walk · arrive HH:MM".
  //   go    ("בדרך")       : step by step until arrival, live.
  // =====================================================================================================
  function stopItem(st) {
    return `<li data-code="${st.code}"><span class="st-ic">${STOP_SVG}</span><span class="pk-tx"><b>${esc(st.name)}</b><em class="st-side">${esc(stopSide(st))}</em><small>תחנה ${st.code} · ${esc(lineIds(st))}</small></span></li>`;
  }
  // Where I am (kept for the whole visit).
  let nearLL = null, nearAt = 0, locating = null;
  function locateMe(quiet) {
    if (!navigator.geolocation) { if (!quiet) toast("הדפדפן לא תומך במיקום"); return Promise.resolve(null); }
    if (nearLL && Date.now() - nearAt < 60000) return Promise.resolve(nearLL);
    if (locating) return locating;
    locating = new Promise(res => navigator.geolocation.getCurrentPosition(pos => {
      nearLL = [pos.coords.latitude, pos.coords.longitude]; nearAt = Date.now();
      store.set("nearOk", true);
      locating = null; res(nearLL);
    }, () => {
      locating = null;
      if (!quiet) toast("לא הצלחנו לדעת איפה אתם. צריך לאשר גישה למיקום (בלחיצה על המנעול ליד כתובת האתר).");
      res(null);
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 }));
    return locating;
  }
  const nearStops = (n = 6, ll = nearLL) => !ll ? [] : [...STOPS.values()].map(st => ({ st, d: L.latLng(st.ll).distanceTo(ll) }))
    .sort((a, b) => a.d - b.d).slice(0, n);
  const fmtDist = d => d < 1000 ? Math.round(d / 10) * 10 + " מ׳" : (d / 1000).toFixed(1) + " ק״מ";
  const walkS = d => Math.round(d * 1.3 / 80 * 60); // streets aren't straight: ×1.3, 80 m a minute
  const walkMin = d => Math.max(1, Math.round(walkS(d) / 60));
  // Which way the buses leave this stop (degrees from north).
  const bearingCache = new Map();
  function stopBearing(st) {
    if (bearingCache.has(st.code)) return bearingCache.get(st.code);
    let deg = null;
    const x = st.serves.find(s => !s.last) || st.serves[0];
    if (x) {
      const dir = x.line.dirs[x.dirKey], d = dir.stopD[x.i], a = pointAt(dir, d - 20).ll, b = pointAt(dir, d + 40).ll;
      const dy = b[0] - a[0], dx = (b[1] - a[1]) * Math.cos(a[0] * Math.PI / 180);
      if (dx || dy) deg = Math.round(Math.atan2(dx, dy) * 180 / Math.PI);
    }
    bearingCache.set(st.code, deg);
    return deg;
  }
  // The next bus at a stop, short (live first, else the timetable).
  function nextShort(code, now, t) {
    const c = stopCache.get(code), a = (arrivalsAt(code, now) || [])[0];
    if (a) return { line: a.v.line_name, color: visitColor(a.v), eta: a.eta, when: a.eta < 60 ? "מגיע" : a.eta < 5400 ? `${mins(a.eta)} דק׳` : fmtClock(t + a.eta), live: a.fresh, dest: a.v.dest };
    const n = schedNext(code, t);
    if (c && (c.visits || c.err)) return n ? { line: n.line.id, color: n.line.color, eta: n.at - t, when: fmtClock(n.at), sched: true, dest: shortName(n.to) } : c.err ? { off: true } : { none: true };
    return { loading: true };
  }
  const greeting = () => { const h = Math.floor(T() / 3600) % 24; return h < 5 ? "לילה טוב 🌙" : h < 12 ? "בוקר טוב ☀️" : h < 17 ? "צהריים טובים 🌤️" : h < 21 ? "ערב טוב 🌆" : "לילה טוב 🌙"; };

  // ---------- Places ----------
  // Popular places: found by the name of a stop next to them.
  const POPULAR = [
    ["🛍️", "קניון קריון", /^קריון\/ד\. עכו/], ["🛍️", "קניון כפיר", /^קניון כפיר/], ["🚆", "רכבת חוצות המפרץ", /^ת\. רכבת חוצות המפרץ/],
    ["🚆", "רכבת קרית מוצקין", /^ת\. רכבת קרית מוצקין/], ["🚌", "מרכזית המפרץ", /^ת\. מרכזית המפרץ/], ["🚌", "מרכזית הקריות", /^מרכזית הקריות/],
    ["🛋️", "איקאה", /^איקאה/], ["🛍️", "גרנד קניון", /^גרנד קניון/], ["🏥", "קופת חולים העצמאות", /^קופת חולים\/העצמאות/], ["🛍️", "לב המפרץ", /^קניון לב המפרץ|^לב המפרץ/],
  ].map(([icon, name, re]) => { const st = [...STOPS.values()].find(s => re.test(s.name)); return st && { icon, name, ll: st.ll }; }).filter(Boolean);
  const PLACE_KINDS = { home: ["🏠", "הבית"], work: ["💼", "העבודה"], star: ["⭐", ""] };
  function places() {
    const saved = store.get("places", null);
    if (Array.isArray(saved)) return saved;

    // Earlier releases saved home/work as {line, dir, stop}, then added favorite stops separately.
    const migrated = [];
    const addStop = (kind, code) => {
      const stop = STOPS.get(String(code));
      if (!stop || !["home", "work", "star"].includes(kind)) return;
      if (migrated.some(p => p.kind === kind && p.ll === stop.ll)) return;
      if (kind !== "star" && migrated.some(p => p.kind === kind)) kind = "star";
      if (kind === "star" && migrated.some(p => p.ll === stop.ll)) return;
      migrated.push({ kind, name: stop.name, ll: stop.ll });
    };
    for (const kind of ["home", "work"]) addStop(kind, saved?.[kind]?.stop);
    const favorites = store.get("favStops", []);
    if (Array.isArray(favorites)) favorites.forEach(f => addStop(f?.kind, f?.code));
    store.set("places", migrated);
    return migrated;
  }
  const samePlace = (a, b) => a && b && Math.abs(a.ll[0] - b.ll[0]) < 1e-4 && Math.abs(a.ll[1] - b.ll[1]) < 1e-4;
  const placeOf = to => places().find(p => samePlace(p, to));
  const placeLabel = p => (PLACE_KINDS[p.kind][1] || p.name);
  function savePlace(to, kind) {
    let p = places().filter(x => !samePlace(x, to));
    if (kind) {
      if (kind !== "star") p = p.filter(x => x.kind !== kind);
      p.push({ kind, name: to.name, ll: to.ll });
      p.sort((a, b) => "hws".indexOf(a.kind[0]) - "hws".indexOf(b.kind[0]));
    }
    store.set("places", p);
  }
  // Addresses: OpenStreetMap search, limited to the Haifa bay (asked only on purpose, never while typing).
  async function findAddress(q) {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&accept-language=he&limit=6&bounded=1&viewbox=34.975,32.875,35.175,32.745&q=${encodeURIComponent(q)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(res.status);
    return (await res.json()).map(r => ({ name: r.display_name.split(",").slice(0, 2).join(",").trim(), ll: [+r.lat, +r.lon] }));
  }

  // ---------- Route finding (on the phone, from data.js + live arrivals) ----------
  const NEAR_M = 900, CHANGE_M = 150;
  let stopDirsIdx = null; // stop code -> [{dir, i, line}]
  function stopDirs() {
    if (stopDirsIdx) return stopDirsIdx;
    stopDirsIdx = new Map();
    for (const line of DATA.lines) for (const [k, dir] of Object.entries(line.dirs)) dir.stops.forEach((s, i) => {
      const c = String(s[0]);
      if (!stopDirsIdx.has(c)) stopDirsIdx.set(c, []);
      stopDirsIdx.get(c).push({ dir, i, line, k });
    });
    return stopDirsIdx;
  }
  const nearCache = new Map(); // stop code -> stops within CHANGE_M (for changing buses)
  function stopsNear(code) {
    if (nearCache.has(code)) return nearCache.get(code);
    const st = STOPS.get(code), out = [...STOPS.values()].filter(o => L.latLng(st.ll).distanceTo(o.ll) <= CHANGE_M);
    nearCache.set(code, out);
    return out;
  }
  // When can I board this line at stop i, if I'm there at "ready" (seconds of the day)? Live first.
  function boardAt(line, dir, i, ready, now, t) {
    const code = String(dir.stops[i][0]);
    const live = (arrivalsAt(code, now) || []).filter(a => String(a.v.line) === String(dir.line_ref) && t + a.eta >= ready - 30);
    if (live.length) return { at: t + live[0].eta, live: live[0].fresh, journey: live[0].v.trip, kind: "live" };
    for (const dep of dir.departures) { const at = dep + dir.off[i]; if (at >= ready) return { at, kind: "sched", dep }; }
    return null;
  }
  // Up to 3 ways from "from" to "to" ([lat, lon] each), sorted by arrival time; plus walking when sensible.
  function findRoutes(from, to, now = Date.now()) {
    const t = T(), out = [];
    const direct = L.latLng(from).distanceTo(to);
    const walkAll = walkS(direct);
    const near = (ll) => [...STOPS.values()].map(st => ({ st, d: L.latLng(st.ll).distanceTo(ll) })).filter(x => x.d <= NEAR_M);
    const O = new Map(near(from).map(x => [x.st.code, x.d])), D = new Map(near(to).map(x => [x.st.code, x.d]));
    const idx = stopDirs();
    // For every direction: the best stop to get on (near me) and to get off (near the destination).
    const seen = new Set();
    for (const [code, d1] of O) for (const { dir, i, line } of idx.get(code) || []) {
      if (seen.has(dir)) continue;
      // best boarding index on this dir: the least walking
      let bi = -1, bw = Infinity;
      dir.stops.forEach((s, k) => { const w = O.get(String(s[0])); if (w != null && w < bw && k < dir.stops.length - 1) { bw = w; bi = k; } });
      seen.add(dir);
      if (bi < 0) continue;
      let bj = -1, bc = Infinity;
      for (let k = bi + 1; k < dir.stops.length; k++) {
        const w = D.get(String(dir.stops[k][0]));
        if (w == null) continue;
        const c = dir.off[k] - dir.off[bi] + walkS(w);
        if (c < bc) { bc = c; bj = k; }
      }
      if (bj < 0) continue;
      const w1 = walkS(bw), b = boardAt(line, dir, bi, t + w1, now, t);
      if (!b) continue;
      const w2 = walkS(D.get(String(dir.stops[bj][0])));
      out.push({ legs: [{ line, dir, i: bi, j: bj, board: b }], walk1: w1, walk2: w2, leave: b.at - w1, arrive: b.at + dir.off[bj] - dir.off[bi] + w2 });
    }
    // One change, when there is no good direct way.
    const bestDirect = out.reduce((m, o) => Math.min(m, o.arrive), Infinity);
    if (!out.length || bestDirect - t > 40 * 60) {
      // directions that reach the destination: dir -> best (j, walk) for each possible boarding index
      const endDirs = new Map();
      for (const [code] of D) for (const { dir } of idx.get(code) || []) endDirs.set(dir, true);
      const tried = new Set();
      for (const [code, d1] of O) for (const { dir: A, i, line: la } of idx.get(code) || []) {
        const key = A.line_ref + "|" + i;
        if (tried.has(key)) continue;
        tried.add(key);
        const w1 = walkS(d1), b = boardAt(la, A, i, t + w1, now, t);
        if (!b) continue;
        for (let k = i + 1; k < A.stops.length; k++) {
          const kc = String(A.stops[k][0]), offA = b.at + A.off[k] - A.off[i];
          for (const nb of stopsNear(kc)) for (const { dir: B, i: bi, line: lb } of idx.get(nb.code) || []) {
            if (lb === la || !endDirs.has(B)) continue;
            let bj = -1, bc = Infinity;
            for (let m = bi + 1; m < B.stops.length; m++) {
              const w = D.get(String(B.stops[m][0]));
              if (w == null) continue;
              const c = B.off[m] - B.off[bi] + walkS(w);
              if (c < bc) { bc = c; bj = m; }
            }
            if (bj < 0) continue;
            const wt = walkS(L.latLng(STOPS.get(kc).ll).distanceTo(nb.ll));
            const b2 = boardAt(lb, B, bi, offA + wt + 60, now, t);
            if (!b2) continue;
            const w2 = walkS(D.get(String(B.stops[bj][0])));
            out.push({ legs: [{ line: la, dir: A, i, j: k, board: b }, { line: lb, dir: B, i: bi, j: bj, board: b2 }], walk1: w1, walkT: wt, walk2: w2, leave: b.at - w1, arrive: b2.at + B.off[bj] - B.off[bi] + w2 });
          }
        }
      }
    }
    // Keep the best per line combination, then the 3 earliest arrivals.
    const best = new Map();
    for (const o of out) {
      if (o.leave < t - 60) continue;
      const k = o.legs.length > 1 ? "change>" + o.legs[1].line.id : o.legs.map(l => l.line.id).join(">"); // one way per bus I change to
      const p = best.get(k);
      if (!p || o.arrive < p.arrive || (o.arrive === p.arrive && o.walk1 + o.walk2 < p.walk1 + p.walk2)) best.set(k, o);
    }
    let list = [...best.values()].sort((a, b) => a.arrive - b.arrive || a.legs.length - b.legs.length);
    // a change that arrives only a little earlier than a direct bus isn't worth it
    list = list.filter(o => o.legs.length === 1 || !list.some(d => d.legs.length === 1 && d.arrive - o.arrive < 10 * 60));
    if (list.length) list = list.filter(o => o.arrive <= list[0].arrive + 30 * 60).slice(0, 3); // not much later than the best
    const walk = { walk: true, walk1: walkAll, leave: t, arrive: t + walkAll, legs: [] };
    if (direct < 500 || (walkAll < 35 * 60 && (!list.length || walk.arrive <= list[0].arrive + 5 * 60))) list.unshift(walk);
    else if (!list.length && walkAll < 90 * 60) list.push(walk);
    return list.slice(0, 3);
  }
  const optKey = o => o.walk ? "walk" : o.legs.map(l => `${l.line.id}@${l.dir.stops[l.i][0]}`).join(">");
  const stopName = (l, k) => l.dir.stops[k][1];
  function leaveText(o, t) {
    const s = o.leave - t;
    return s <= 30 ? "צאו עכשיו" : s < 5400 ? `צאו בעוד ${mins(s)} דק׳` : `צאו ב-${fmtClock(o.leave)}`;
  }

  // ---------- Screen 1: "לאן?" ----------
  // V2 Map screen with nothing chosen yet: every stop on the map, and a short card that says what to do.
  function buildMapIdle() {
    viewHead("מפה", "לחצו על תחנה כדי לראות מה מגיע אליה");
    const box = document.createElement("div");
    box.className = "map-idle";
    box.innerHTML = `<button type="button" class="mi-btn" data-near>${v2Svg("pin")}<span>התחנה הקרובה אליי</span></button>
      <button type="button" class="mi-btn" data-lines>${v2Svg("bus")}<span>בחירת קו</span></button>`;
    heroBox.appendChild(box);
    on(box, "click", e => {
      if (e.target.closest("[data-near]")) locateMe(false).then(ll => { if (ll) { const n = nearStops(1)[0]; if (n) openStop(n.st.code); } });
      else if (e.target.closest("[data-lines]") && window.KA_V2) window.KA_V2.show("lines");
    });
  }
  function buildHome(v) {
    const pick = v.pickFrom; // choosing where I start from (no location)
    if (nav.length > 1) viewHead(pick ? "מאיפה יוצאים?" : "לאן נוסעים?", "");
    else {
      const h = document.createElement("div");
      h.className = "hm-hello";
      h.innerHTML = `${greeting()}<small>לאן נוסעים?</small>`;
      heroBox.appendChild(h);
    }
    const box = document.createElement("div");
    box.className = "home";
    box.innerHTML = `<form class="hm-form"><input class="hm-search" type="search" enterkeyhint="search" autocomplete="off" placeholder="${pick ? "כתובת, מקום או תחנה" : "🔍 מקום, כתובת או תחנה"}" aria-label="לאן נוסעים"></form>`;
    heroBox.appendChild(box);
    const input = box.querySelector(".hm-search");
    const choose = to => {
      if (pick) { const r = nav[nav.length - 2]; r.from = to; back(); return; }
      go({ v: "route", to });
    };
    // Below the search: my places, popular places, "I'm at a stop".
    const list = document.createElement("div");
    list.className = "hm-body";
    body.appendChild(list);
    let found = [], addr = null;
    const draw = () => {
      const q = input.value.trim();
      if (!q) {
        const p = places();
        list.innerHTML = (pick ? `<button class="hm-me" data-me>📍 מהמיקום שלי</button>` : "")
          + (p.length ? `<div class="hm-sec">המקומות שלי</div><div class="pl-row">${p.map((x, k) => `<button class="pl" data-place="${k}"><span class="pl-ic">${PLACE_KINDS[x.kind][0]}</span><b>${esc(placeLabel(x))}</b><small class="pl-next">${x.kind !== "star" ? esc(x.name) : ""}</small></button>`).join("")}</div>` : "")
          + `<div class="hm-sec">מקומות פופולריים</div><div class="pop">${POPULAR.map((x, k) => `<button data-pop="${k}"><span>${x.icon}</span>${esc(x.name)}</button>`).join("")}</div>`
          + (pick ? "" : `<button class="at-stop" data-allines><span class="as-ic">🚌</span><span class="as-tx"><b>קו שלם על המפה</b><small class="as-next">בחרו קו, וראו את המסלול והאוטובוסים</small></span></button><div class="hm-sec">כבר בתחנה?</div><button class="at-stop" data-atstop><span class="as-ic">🚏</span><span class="as-tx"><b>מה מגיע לתחנה הקרובה</b><small class="as-next">${nearLL ? "" : "לחצו כדי למצוא את התחנה הכי קרובה"}</small></span></button>`);
        return;
      }
      const ql = q.replace(/["'׳״]/g, "");
      const lineId = q.replace(/\s/g, "");
      const lineHit = !pick && /^\d+[א-ת]?$/.test(lineId) && lineById(lineId) ? lineId : null;
      const lineRow = lineHit ? `<li data-line="${esc(lineHit)}"><span class="f-ic">🚌</span><span class="pk-tx"><b>קו ${esc(lineHit)} על המפה</b><small>המסלול וכל האוטובוסים בזמן אמת</small></span></li>` : "";
      const pops = POPULAR.filter(x => x.name.includes(ql));
      const pl = places().filter(x => x.name.includes(ql) || placeLabel(x).includes(ql));
      const score = st => st.code === q ? 0 : st.name.startsWith(q) ? 1 : 2;
      const sts = [...STOPS.values()].filter(st => st.name.includes(q) || st.code.startsWith(q)).sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name, "he")).slice(0, 12);
      found = [...pl.map(x => ({ icon: PLACE_KINDS[x.kind][0], name: x.name, label: placeLabel(x), ll: x.ll })), ...pops.map(x => ({ icon: x.icon, name: x.name, ll: x.ll })),
        ...sts.map(st => ({ icon: "🚏", name: st.name, sub: `${st.city ? st.city + " · " : ""}תחנה ${st.code}`, ll: st.ll }))];
      list.innerHTML = `<ul class="pk-list st-list">${lineRow}${found.map((x, k) => `<li data-found="${k}"><span class="f-ic">${x.icon}</span><span class="pk-tx"><b>${esc(x.label || x.name)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ""}</span></li>`).join("")}
        <li data-addr class="f-addr"><span class="f-ic">🔎</span><span class="pk-tx"><b>חיפוש הכתובת "${esc(q)}"</b><small>רחוב ומספר, למשל "העצמאות 40 קרית אתא"</small></span></li></ul><div class="addr-res"></div>`;
    };
    const searchAddr = async () => {
      const q = input.value.trim();
      if (!q) return;
      const out = list.querySelector(".addr-res") || list;
      out.innerHTML = `<div class="hm-sec"><span class="spin"></span> מחפשים…</div>`;
      try {
        addr = await findAddress(/קרי|חיפה|נשר|ביאליק|מוצקין|ים/.test(q) ? q : q + " קרית אתא");
        out.innerHTML = addr.length ? `<div class="hm-sec">כתובות</div><ul class="pk-list st-list">${addr.map((x, k) => `<li data-ad="${k}"><span class="f-ic">📍</span><span class="pk-tx"><b>${esc(x.name)}</b></span></li>`).join("")}</ul>`
          : `<div class="hm-sec">לא מצאנו את הכתובת הזו. אפשר לנסות בלי מספר בית, או לבחור תחנה קרובה.</div>`;
      } catch (e) { out.innerHTML = `<div class="hm-sec">אין חיבור לחיפוש כתובות כרגע</div>`; }
    };
    box.querySelector("form").addEventListener("submit", e => { e.preventDefault(); input.blur(); searchAddr(); });
    input.addEventListener("input", draw);
    input.addEventListener("focus", () => { if (!isSide() && snap < 3) { snap = 3; applySheet(); } });
    list.addEventListener("click", e => {
      const el = e.target.closest("[data-place],[data-pop],[data-found],[data-ad],[data-addr],[data-atstop],[data-me],[data-allines],[data-line]");
      if (!el) return;
      const d = el.dataset;
      if (d.line != null) go({ v: "lines", start: d.line });
      else if (d.allines != null) go({ v: "lines" });
      else if (d.place != null) { const p = places()[+d.place]; choose({ name: placeLabel(p), ll: p.ll }); }
      else if (d.pop != null) choose({ name: POPULAR[+d.pop].name, ll: POPULAR[+d.pop].ll });
      else if (d.found != null) { const f = found[+d.found]; choose({ name: f.label || f.name, ll: f.ll }); }
      else if (d.ad != null) choose(addr[+d.ad]);
      else if (d.addr != null) searchAddr();
      else if (d.me != null) { const r = nav[nav.length - 2]; r.from = null; back(); }
      else if (d.atstop != null) locateMe(false).then(ll => { if (ll) { const n = nearStops(1)[0]; if (n) openStop(n.st.code); } });
    });
    draw();
    if (!pick && !nearLL) try { navigator.permissions.query({ name: "geolocation" }).then(p => { if (p.state === "granted" && cur() === v) locateMe(true).then(() => { if (cur() === v) { extraSig = ""; buildStopsLayer(); renderSlow(); pollBoard(true); fitVisible(true, true); } }); }).catch(() => {}); } catch (e) {}
  }
  function renderHome(now) {
    const t = T(), el = body.querySelector(".as-next");
    if (el && nearLL) {
      const n = nearStops(1)[0];
      if (n) {
        const x = nextShort(n.st.code, now, t);
        setHtml(el, `${esc(n.st.name)} · ${fmtDist(n.d)}` + (x.line ? ` · <b class="ln-chip" style="--c:${x.color}">${esc(x.line)}</b> ${x.sched ? "ב-" : x.eta >= 60 && x.eta < 5400 ? "בעוד " : ""}${esc(x.when)}` : ""));
      }
    }
    // "leave in" for my places (from where I am)
    if (nearLL) body.querySelectorAll(".pl").forEach(b => {
      const p = places()[+b.dataset.place];
      if (!p) return;
      const o = findRoutes(nearLL, p.ll, now)[0];
      setHtml(b.querySelector(".pl-next"), !o ? "אין דרך טובה עכשיו" : o.walk ? `🚶 ${mins(o.walk1)} דק׳ הליכה` : `${leaveText(o, t)} · קו ${esc(o.legs[0].line.id)}`);
    });
  }
  function renderHomeMap() {
    const sig = JSON.stringify(["home", nearLL, places().length]);
    if (sig === extraSig) return;
    extraSig = sig;
    extraLayer.clearLayers();
    if (nearLL) L.marker(nearLL, { interactive: false, keyboard: false, zIndexOffset: 500,
      icon: L.divIcon({ className: "", iconSize: [22, 22], iconAnchor: [11, 11], html: `<div class="me-dot"></div>` }) }).addTo(extraLayer);
    for (const p of places()) L.marker(p.ll, { keyboard: false, zIndexOffset: 450,
      icon: L.divIcon({ className: "", iconSize: [0, 0], html: `<div class="pl-pin"><span>${PLACE_KINDS[p.kind][0]}</span>${esc(placeLabel(p))}</div>` })
    }).on("click", () => go({ v: "route", to: { name: placeLabel(p), ll: p.ll } })).addTo(extraLayer);
  }

  // ---------- Screen 2: "איך מגיעים" ----------
  function routeFrom(v) { return v.from ? v.from.ll : nearLL; }
  function buildRoute(v) {
    const pl = placeOf(v.to);
    const head = viewHead(`אל ${esc(v.to.name)}`, `מ: <button class="link-btn" data-from>${v.from ? esc(v.from.name) : "📍 המיקום שלי"}</button>`,
      `<button class="vh-ib ln-star${pl ? " is-on" : ""}" data-save aria-label="שמירה במקומות שלי">${pl ? "★" : "☆"}</button>`);
    head.querySelector("[data-from]").addEventListener("click", () => go({ v: "home", pickFrom: true }));
    const pick = document.createElement("div");
    pick.className = "fav-pick";
    pick.hidden = true;
    pick.innerHTML = `<span>לשמור בשם:</span><button data-kind="home">🏠 הבית</button><button data-kind="work">💼 העבודה</button><button data-kind="star">⭐ מקום שמור</button>`;
    heroBox.appendChild(pick);
    head.querySelector("[data-save]").addEventListener("click", () => {
      if (placeOf(v.to)) { savePlace(v.to, null); toast("הוסר מהמקומות שלי"); buildSheet(); return; }
      pick.hidden = !pick.hidden; requestAnimationFrame(() => applySheet());
    });
    pick.addEventListener("click", e => {
      const b = e.target.closest("[data-kind]");
      if (!b) return;
      savePlace(v.to, b.dataset.kind);
      toast("נשמר · יופיע במסך הראשון עם \"צאו בעוד…\"");
      buildSheet();
    });
    body.innerHTML = `<div class="wy-list"></div>`;
    on(body, "click", e => {
      if (e.target.closest("[data-go]")) { e.stopPropagation(); const o = (v.opts || []).find(x => optKey(x) === v.sel); if (o) go({ v: "go", to: v.to, from: v.from, key: v.sel, step: 0 }); return; }
      if (e.target.closest("[data-locate]")) { locateMe(false).then(ll => { if (ll && cur() === v) { buildSheet(); renderSlow(); pollBoard(true); } }); return; }
      if (e.target.closest("[data-pickfrom]")) { go({ v: "home", pickFrom: true }); return; }
      const c = e.target.closest("[data-opt]");
      if (c) { v.sel = c.dataset.opt; v.drawn = ""; renderSlow(); fitVisible(true, true); }
    });
    if (!routeFrom(v)) locateMe(true).then(ll => { if (ll && cur() === v) { renderSlow(); pollBoard(true); fitVisible(true, true); } });
  }
  function legHtml(o) {
    if (o.walk) return `<span class="lg-w">🚶 ${mins(o.walk1)} דק׳ הליכה</span>`;
    const parts = [`<span class="lg-w">🚶 ${mins(o.walk1)}</span>`];
    o.legs.forEach((l, k) => {
      if (k) parts.push(`<span class="lg-w">🚶 ${mins(o.walkT || 60)}</span>`);
      parts.push(`<span class="lg-b" style="--c:${l.line.color}">${BUS_SVG}${esc(l.line.id)}</span>`);
    });
    parts.push(`<span class="lg-w">🚶 ${mins(o.walk2)}</span>`);
    return parts.join(`<i class="lg-sep">‹</i>`);
  }
  function renderRoute(v, now) {
    const t = T(), from = routeFrom(v), el = body.querySelector(".wy-list"), goBtn = { };
    if (!from) {
      setHtml(el, `<div class="bh is-empty"><b>📍 מאיפה יוצאים?</b><span>כדי למצוא את הדרך צריך לדעת איפה אתם</span>
        <button class="btn" data-locate>להשתמש במיקום שלי</button><button class="link-btn" data-pickfrom>או לבחור נקודת יציאה</button></div>`);
      goBtn.hidden = true; return;
    }
    const opts = v.opts = findRoutes(from, v.to.ll, now);
    if (!opts.length) {
      setHtml(el, `<div class="bh is-empty"><b>😕 לא מצאנו אוטובוס טוב עכשיו</b><span>אולי אין יותר נסיעות היום, או שהיעד רחוק מהקווים שאנחנו מכירים.</span></div>`);
      goBtn.hidden = true; v.sel = null; return;
    }
    if (!v.sel || !opts.some(o => optKey(o) === v.sel)) v.sel = optKey(opts[0]);
    setHtml(el, opts.map(o => {
      const k = optKey(o), l = o.legs[0];
      const live = l && l.board.kind === "live";
      return `<button class="wy${k === v.sel ? " is-on" : ""}" data-opt="${esc(k)}">
        <span class="wy-top"><b class="wy-leave">${o.walk ? "ללכת ברגל" : leaveText(o, t)}</b><span class="wy-arr">מגיעים ב-<b>${fmtClock(o.arrive)}</b></span></span>
        <span class="wy-legs">${legHtml(o)}</span>
        ${k === v.sel ? `<span class="btn wy-go" data-go>🚀 יוצאים לדרך</span>` : ""}
        ${l ? `<span class="wy-sub">עולים ב<b>${esc(stopName(l, l.i))}</b> · ${live ? `<i class="live-dot"></i> האוטובוס מגיע בעוד ${mins(l.board.at - t)} דק׳` : `לפי לוח הזמנים ב-${fmtClock(l.board.at)}`}${o.legs[1] ? ` · מחליפים ב${esc(stopName(l, l.j))}` : ""}</span>` : ""}
      </button>`;
    }).join(""));
    goBtn.hidden = false;
    drawRouteMap(v, opts.find(o => optKey(o) === v.sel), from);
  }
  // The chosen way on the map: walking dotted, the bus in the line's color, live buses on it.
  function drawRouteMap(v, o, from) {
    const sig = JSON.stringify([v.v, v.sel, from, v.to.ll]);
    if (v.drawn === sig) return;
    v.drawn = sig;
    extraSig = "";
    extraLayer.clearLayers();
    const walkLine = (a, b) => L.polyline([a, b], { color: "#64748b", weight: 4, dashArray: "1 8", lineCap: "round", interactive: false }).addTo(extraLayer);
    const pin = (ll, html, cls) => L.marker(ll, { interactive: false, keyboard: false, zIndexOffset: 700, icon: L.divIcon({ className: "", iconSize: [0, 0], html: `<div class="${cls}">${html}</div>` }) }).addTo(extraLayer);
    pin(from, "", "me-dot wy-me");
    pin(v.to.ll, `🏁 ${esc(v.to.name)}`, "wy-to");
    if (!o) return;
    if (o.walk) { walkLine(from, v.to.ll); return; }
    let prev = from;
    o.legs.forEach((l, k) => {
      const a = stopLL(l.dir.stops[l.i]), b = stopLL(l.dir.stops[l.j]);
      walkLine(prev, a);
      L.polyline(sliceRoute(l.dir, l.dir.stopD[l.i], l.dir.stopD[l.j]), { color: l.line.color, weight: 7, opacity: .9, interactive: false }).addTo(extraLayer);
      pin(a, `<b style="--c:${l.line.color}">${esc(l.line.id)}</b>${k ? "החלפה" : "עולים"}`, "wy-stop");
      pin(b, "יורדים", "wy-stop wy-off");
      prev = b;
    });
    walkLine(prev, v.to.ll);
  }
  // Live buses for the chosen way (the first bus to board).
  function routeBuses(v, now) {
    const o = (v.opts || []).find(x => optKey(x) === v.sel), l = o && o.legs[0];
    busLayer.clearLayers();
    if (!l) return;
    const code = String(l.dir.stops[l.i][0]);
    for (const a of (arrivalsAt(code, now) || []).filter(a => String(a.v.line) === String(l.dir.line_ref) && a.v.lat != null && a.age != null && a.age < GPS_STALE).slice(0, 2))
      L.marker([a.v.lat, a.v.lon], { pane: "buses", keyboard: false, interactive: false,
        icon: L.divIcon({ className: "", iconSize: [54, 30], iconAnchor: [27, 15], html: `<div class="xb${a.fresh ? "" : " old"}" style="--c:${l.line.color}">${BUS_SVG}<b>${esc(a.v.line_name)}</b></div>` }) }).addTo(busLayer);
  }
  const busLayer = L.layerGroup().addTo(map);

  // ---------- Screen 3: "בדרך" ----------
  function buildGo(v) {
    const head = viewHead(`בדרך אל ${esc(v.to.name)}`, "", `<button class="vh-ib" data-end aria-label="סיום">✕</button>`);
    head.querySelector("[data-end]").addEventListener("click", () => V2 ? leaveMapTo("home") : go({ v: "home" }, "reset"));
    body.innerHTML = `<div class="gs"></div>`;
    on(body, "click", e => {
      if (e.target.closest("[data-next]")) { v.step = Math.min((v.plan || []).length - 1, (v.step || 0) + 1); v.manual = true; renderSlow(); }
      const s = e.target.closest("[data-save]");
      if (s) { savePlace(v.to, s.dataset.save); toast("נשמר במקומות שלי ⭐"); s.parentElement.remove(); }
    });
    try { if ("Notification" in window && Notification.permission === "default") Notification.requestPermission(); } catch (e) {}
  }
  function goPlan(v, now) {
    // Recompute the way from where I am now, but stick to the chosen lines.
    if (!v.opt) {
      const from = v.from ? v.from.ll : nearLL;
      if (!from) return null;
      v.opt = findRoutes(from, v.to.ll, now).find(o => optKey(o) === v.key) || findRoutes(from, v.to.ll, now)[0];
      if (!v.opt) return null;
      const o = v.opt, steps = [];
      if (o.walk) steps.push({ kind: "walk", to: v.to.ll, name: v.to.name });
      else o.legs.forEach((l, k) => {
        steps.push({ kind: "walk", to: stopLL(l.dir.stops[l.i]), name: stopName(l, l.i), leg: l, first: k === 0 });
        steps.push({ kind: "wait", leg: l });
        steps.push({ kind: "ride", leg: l });
      });
      if (!o.walk) steps.push({ kind: "walk", to: v.to.ll, name: v.to.name, last: true });
      steps.push({ kind: "done" });
      v.plan = steps;
      v.step = 0;
    }
    return v.plan;
  }
  function renderGo(v, now) {
    const t = T(), el = body.querySelector(".gs"), steps = goPlan(v, now);
    if (!steps) { setHtml(el, `<div class="bh is-empty"><span class="spin"></span><span>מחשבים את הדרך…</span></div>`); return; }
    const me = state.gpsPos || nearLL;
    // Move forward by itself where we can tell.
    let s = steps[v.step];
    if (me && s.kind === "walk" && L.latLng(me).distanceTo(s.to) < (s.last || !s.leg ? 60 : 40)) v.step++;
    s = steps[v.step];
    if (s.kind === "wait" && me) { // on the bus once I'm moving along it, past the stop
      const d = project(s.leg.dir, me[0], me[1]), sd = s.leg.dir.stopD[s.leg.i];
      if (d > sd + 120 && distToRoute(s.leg.dir, me) < 60) v.step++;
    }
    s = steps[v.step];
    if (s.kind === "ride" && me) {
      const d = project(s.leg.dir, me[0], me[1]);
      if (d >= s.leg.dir.stopD[s.leg.j] + 40) v.step++;
    }
    s = steps[v.step];
    const lineChip = l => `<b class="ln-chip big" style="--c:${l.line.color}">${esc(l.line.id)}</b>`;
    let big = "", sub = "";
    if (s.kind === "walk") {
      const dm = me ? L.latLng(me).distanceTo(s.to) : null;
      big = s.leg ? `🚶 הולכים לתחנה <b>${esc(s.name)}</b>` : `🚶 הולכים אל <b>${esc(s.name)}</b>`;
      if (s.leg) {
        const b = boardAt(s.leg.line, s.leg.dir, s.leg.i, t + (dm != null ? walkS(dm) : 0), now, t);
        const spare = b ? b.at - t - (dm != null ? walkS(dm) : 0) : null;
        sub = `${dm != null ? `${fmtDist(dm)} · ${walkMin(dm)} דק׳ הליכה<br>` : ""}${b ? `קו ${lineChip(s.leg)} מגיע לתחנה ${b.kind === "live" ? `בעוד <b>${mins(b.at - t)} דק׳</b>` : `ב-${fmtClock(b.at)}`}` : ""}`
          + (spare != null ? `<div class="gs-tip ${spare < 90 ? "is-hot" : ""}">${spare < 90 ? "⏰ כדאי לזרז את הצעד!" : `יש לכם עוד ${mins(spare)} דק׳ לפני שצריך לצאת`}</div>` : "");
        if (spare != null && spare < 60 && !v.warned) { v.warned = true; notify("⏰ הגיע הזמן לצאת", `קו ${s.leg.line.id} מגיע ל${s.name} בקרוב`, true); }
      } else sub = dm != null ? `עוד ${fmtDist(dm)} · ${walkMin(dm)} דק׳` : "";
    } else if (s.kind === "wait") {
      const b = boardAt(s.leg.line, s.leg.dir, s.leg.i, t - 30, now, t);
      big = `🚏 מחכים לקו ${lineChip(s.leg)}`;
      sub = b ? (b.at - t < 60 ? `<b class="gs-now">מגיע עכשיו!</b>` : `מגיע בעוד <b class="gs-num">${mins(b.at - t)}</b> דק׳ ${b.kind === "live" ? `<i class="live-dot"></i>` : "(לפי לוח הזמנים)"}`) : "לא מצאנו את האוטובוס הבא";
      sub += `<br>בתחנה <b>${esc(stopName(s.leg, s.leg.i))}</b> · לכיוון ${esc(shortName(s.leg.dir.to))}`;
    } else if (s.kind === "ride") {
      const l = s.leg, d = me ? project(l.dir, me[0], me[1]) : null;
      let at = l.i;
      if (d != null) for (let k = l.i; k <= l.j; k++) if (l.dir.stopD[k] <= d + 20) at = k;
      const left = l.j - at;
      big = `🚌 נוסעים בקו ${lineChip(l)}`;
      sub = left <= 1 ? `<b class="gs-now">🔔 יורדים בתחנה הבאה: ${esc(stopName(l, l.j))}</b>` : `עוד <b class="gs-num">${left}</b> תחנות · יורדים ב<b>${esc(stopName(l, l.j))}</b>`;
      if (left <= 1 && !v["rang" + l.j]) { v["rang" + l.j] = true; notify("🔔 יורדים בתחנה הבאה", stopName(l, l.j), true); }
      if (d != null) sub += `<div class="trk" style="--c:${l.line.color};--p:${Math.max(0, Math.min(1, (d - l.dir.stopD[l.i]) / ((l.dir.stopD[l.j] - l.dir.stopD[l.i]) || 1))).toFixed(3)}"><div class="trk-bar"><div class="trk-line"><i></i></div><span class="trk-bus">${BUS_SVG}</span></div></div>`;
    } else {
      big = `🎉 הגעתם!`;
      sub = placeOf(v.to) ? "נסיעה טובה 🙂" : `<div class="gs-save">לשמור את ${esc(v.to.name)} במקומות שלי?<span><button class="chip-btn" data-save="home">🏠 הבית</button><button class="chip-btn" data-save="work">💼 העבודה</button><button class="chip-btn" data-save="star">⭐ לשמור</button></span></div>`;
    }
    const list = steps.slice(0, -1).map((x, k) => `<li class="${k < v.step ? "done" : k === v.step ? "is-on" : ""}">${x.kind === "walk" ? `🚶 הליכה אל ${esc(x.name)}` : x.kind === "wait" ? `🚏 מחכים לקו ${esc(x.leg.line.id)}` : `🚌 קו ${esc(x.leg.line.id)} עד ${esc(stopName(x.leg, x.leg.j))}`}</li>`).join("");
    setHtml(el, `<div class="gs-big">${big}</div><div class="gs-sub">${sub}</div>${s.kind === "done" ? "" : `<button class="chip-btn gs-next" data-next>${s.kind === "walk" && s.leg ? "אני בתחנה ▸" : s.kind === "wait" ? "עליתי לאוטובוס ▸" : s.kind === "ride" ? "ירדתי ▸" : "הגעתי ▸"}</button>`}<ol class="gs-steps">${list}</ol>`);
    drawRouteMap({ v: "go", sel: v.key, to: v.to, drawn: v.drawn }, v.opt, v.from ? v.from.ll : nearLL || v.to.ll);
    v.drawn = JSON.stringify(["go", v.key, v.from ? v.from.ll : nearLL || v.to.ll, v.to.ll]);
    // live bus for the current leg
    const leg = s.leg;
    busLayer.clearLayers();
    if (leg) for (const a of (arrivalsAt(String(leg.dir.stops[leg.i][0]), now) || []).filter(a => String(a.v.line) === String(leg.dir.line_ref) && a.v.lat != null && a.age != null && a.age < GPS_STALE).slice(0, 1))
      L.marker([a.v.lat, a.v.lon], { pane: "buses", keyboard: false, interactive: false,
        icon: L.divIcon({ className: "", iconSize: [54, 30], iconAnchor: [27, 15], html: `<div class="xb" style="--c:${leg.line.color}">${BUS_SVG}<b>${esc(a.v.line_name)}</b></div>` }) }).addTo(busLayer);
  }
  function distToRoute(dir, ll) {
    const p = pointAt(dir, project(dir, ll[0], ll[1])).ll;
    return L.latLng(p).distanceTo(ll);
  }

  // Stop: one big answer (the next bus), a 30-minute "radar", then everything else that arrives here.
  function buildStop(v) {
    const st = STOPS.get(v.code);
    if (!st) { setTimeout(() => V2 ? go({ v: "map" }, "reset") : go({ v: "home" }, "reset")); return; }
    const fav = placeOf({ ll: st.ll });
    const os = otherSide(st);
    const head = viewHead(`${fav && fav.kind !== "star" ? `${FAV_KINDS[fav.kind][0]} ` : ""}${esc(st.name)}`, `<b class="vh-side">${esc(stopSide(st))}</b>תחנה ${st.code}`,
      `<span class="vh-btns">${os ? `<button class="vh-ib" data-other aria-label="לצד השני של הכביש" title="לצד השני של הכביש">⇄</button>` : ""}<button class="vh-ib" data-search aria-label="חיפוש" title="חיפוש">${SEARCH_SVG}</button>
      <button class="vh-ib ln-star${fav ? " is-on" : ""}" data-fav aria-label="שמירה בתחנות שלי" title="שמירה בתחנות שלי">${fav ? "★" : "☆"}</button></span>`);
    head.querySelector("[data-search]").addEventListener("click", () => V2 ? leaveMapTo("home", { search: true }) : go({ v: "home" }));
    if (os) head.querySelector("[data-other]").addEventListener("click", () => {
      toast(`עברנו לצד השני: ${stopSide(os)}`);
      go({ v: "stop", code: os.code, filter: [] }, "replace");
    });
    const pick = document.createElement("div");
    pick.className = "fav-pick";
    pick.hidden = true;
    pick.innerHTML = `<span>לשמור בשם:</span><button data-kind="home">🏠 הבית</button><button data-kind="work">💼 העבודה</button><button data-kind="star">⭐ סתם שמורה</button>`;
    heroBox.appendChild(pick);
    head.querySelector("[data-fav]").addEventListener("click", () => {
      if (placeOf({ ll: st.ll })) { savePlace({ name: st.name, ll: st.ll }, null); toast("הוסר מהמקומות שלי"); buildSheet(); renderSlow(); return; }
      pick.hidden = !pick.hidden;
      requestAnimationFrame(() => applySheet());
    });
    pick.addEventListener("click", e => {
      const b = e.target.closest("[data-kind]");
      if (!b) return;
      savePlace({ name: st.name, ll: st.ll }, b.dataset.kind);
      toast(`נשמר${b.dataset.kind === "star" ? "" : ` בשם "${FAV_KINDS[b.dataset.kind][1]}"`} · תופיע במסך הראשי, ואפשר להחליק בין התחנות השמורות`);
      buildSheet(); renderSlow();
    });
    const f = favs(), fi = f.findIndex(x => x.code === v.code);
    if (f.length > 1 && fi >= 0) {
      const dots = document.createElement("div");
      dots.className = "fav-dots";
      dots.innerHTML = f.map((x, k) => `<i class="${k === fi ? "is-on" : ""}"></i>`).join("") + `<small>החליקו לתחנה השמורה הבאה</small>`;
      heroBox.appendChild(dots);
    }
    if (!V2 && !store.get("tipLong", false)) { // V2 has a visible reminder button, so no long-press tip
      const tip = document.createElement("div");
      tip.className = "tip";
      tip.innerHTML = `<span>💡 לחיצה ארוכה על אוטובוס ברשימה = תזכורת מתי לצאת</span><button aria-label="סגירה">✕</button>`;
      tip.querySelector("button").addEventListener("click", () => { store.set("tipLong", true); tip.remove(); });
      heroBox.appendChild(tip);
    }
    body.innerHTML = `<div class="bd-hero"></div>
      <div class="radar"><div class="rd-track"><span class="rd-stop">${STOP_SVG}</span></div><div class="rd-ticks"><span>עכשיו</span><span>10</span><span>20</span><span>30 דק׳</span></div></div>
      <div class="bd-filter"></div><div class="arr"></div>`;
    // Swipe sideways on the big card / radar: the next saved stop.
    let sx = null, sy = 0;
    const swipeArea = el => {
      el.addEventListener("touchstart", e => { e.stopPropagation(); sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
      el.addEventListener("touchend", e => {
        if (sx == null) return;
        const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
        sx = null;
        if (Math.abs(dx) < 60 || Math.abs(dy) > 45 || f.length < 2) return;
        const k = fi < 0 ? 0 : (fi + (dx < 0 ? 1 : -1) + f.length) % f.length;
        swipeTo(f[k].code, dx < 0 ? "left" : "right");
      });
    };
    swipeArea(body.querySelector(".bd-hero"));
    swipeArea(body.querySelector(".radar"));
    // Long press on an arrival = remind me when to leave for it.
    let lp = null, lpDone = false, lx = 0, ly = 0;
    on(body, "pointerdown", e => {
      if (V2) return; // V2 shows a visible reminder button instead of a hidden long press
      const li = e.target.closest("[data-j]");
      if (!li) return;
      lpDone = false; lx = e.clientX; ly = e.clientY;
      clearTimeout(lp);
      lp = setTimeout(() => { lpDone = true; remindFor(v, li.dataset.j); }, 600);
    });
    on(body, "pointermove", e => { if (lp && Math.hypot(e.clientX - lx, e.clientY - ly) > 10) { clearTimeout(lp); lp = null; } });
    ["pointerup", "pointercancel", "pointerleave"].forEach(ev => on(body, ev, () => { clearTimeout(lp); lp = null; }));
    on(body, "contextmenu", e => { if (e.target.closest("[data-j]")) e.preventDefault(); });
    on(body, "click", e => {
      if (lpDone) { lpDone = false; return; }
      const rb = e.target.closest("[data-remind]");
      if (rb) { remindFor(v, rb.dataset.remind); toast("נזכיר לכם לצאת לפי האוטובוס הזה"); return; }
      const fb = e.target.closest("[data-f]");
      if (fb) {
        const id = fb.dataset.f;
        if (id === "*") v.filter = [];
        else v.filter = v.filter.includes(id) ? v.filter.filter(x => x !== id) : v.filter.concat(id);
        extraSig = "";
        renderSlow();
        return;
      }
      if (e.target.closest("[data-retry]")) { pollBoard(true); return; }
      const li = e.target.closest("[data-j]");
      if (li) {
        const a = (arrivalsAt(v.code) || []).find(x => x.v.trip === li.dataset.j);
        if (a) { li.style.viewTransitionName = "trip-card"; openTripFromVisit(v.code, a.v); }
      }
    });
  }
  function swipeTo(code, side) {
    state.stop = code; store.set("stop", code);
    go({ v: "stop", code, filter: [] }, "replace");
    try { navigator.vibrate && navigator.vibrate(8); } catch (e) {}
  }
  function remindFor(v, journey) {
    store.set("tipLong", true);
    const a = (arrivalsAt(v.code) || []).find(x => x.v.trip === journey);
    if (!a) return;
    const r = REF.get(String(a.v.line));
    setAlertFor({ id: r ? r.line.id : null, dir: r ? r.dirKey : null, ref: String(a.v.line), code: v.code, name: a.v.line_name });
  }
  function renderStop(v, now) {
    const t = T(), c = stopCache.get(v.code), all = arrivalsAt(v.code, now);
    const names = [...new Set((all || []).map(a => a.v.line_name).concat(v.filter))]
      .sort((a, b) => (parseInt(a, 10) || 999) - (parseInt(b, 10) || 999) || a.localeCompare(b));
    const colorOf = a => visitColor(a.v);
    const colorByName = nameColor;
    setHtml(body.querySelector(".bd-filter"), names.length < 4 && !v.filter.length ? "" :
      `<button data-f="*" class="${v.filter.length ? "" : "is-on"}">כל הקווים</button>` +
      names.map(n => `<button data-f="${esc(n)}" class="${v.filter.includes(n) ? "is-on" : ""}" style="--c:${colorByName(n)}">${esc(n)}</button>`).join(""));
    const list = (all || []).filter(a => !v.filter.length || v.filter.includes(a.v.line_name));
    // The big answer
    let hero;
    const first = list[0];
    if (DEMO || !RELAY) hero = `<div class="bh is-empty"><b>🧪 מצב הדגמה</b><span>אין זמני הגעה בזמן אמת</span></div>`;
    else if (!c || (!c.visits && !c.err)) hero = `<div class="bh is-empty"><span class="spin"></span><span>מביאים את זמני ההגעה…</span></div>`;
    else if (!c.visits) hero = `<div class="bh is-empty is-err"><b>📡 אין חיבור כרגע</b><span>לא הצלחנו לקבל את זמני ההגעה</span><button class="btn" data-retry>לנסות שוב</button></div>`;
    else if (!first) hero = `<div class="bh is-empty"><b>${v.filter.length && all.length ? "לקווים שבחרתם אין הגעות קרובות" : "שקט בתחנה כרגע 🌙"}</b><span>${quietText(v.code, t)}</span>
      ${v.filter.length && all.length ? `<button class="link-btn" data-f="*">הצגת כל הקווים</button>` : ""}</div>`;
    else {
      const e = first.eta, big = e < 60 ? "מגיע" : e < 5400 ? String(mins(e)) : fmtClock(t + e), unit = e < 60 || e >= 5400 ? "" : "דק׳";
      hero = `<div class="bh${e < 120 ? " is-now" : ""}" data-j="${esc(first.v.trip)}" style="--c:${colorOf(first)}">
        <b class="bh-line">${esc(first.v.line_name)}</b>
        <span class="bh-tx"><small>הבא בתחנה · לכיוון</small><b>${esc(first.v.dest)}</b>${tagHtml(first.fresh ? "live" : "sched")}</span>
        <span class="bh-eta">${e >= 60 && e < 5400 ? "<small>בעוד</small>" : ""}<b class="bh-num" data-k="${big}">${big}</b>${unit ? `<small>${unit}</small>` : ""}</span>${V2 ? `<button class="v2-remind v2-remind-hero" data-remind="${esc(first.v.trip)}" aria-label="תזכורת לצאת לקו ${esc(first.v.line_name)}">${BELL_SVG}</button>` : ""}</div>`;
    }
    const heroEl = body.querySelector(".bd-hero");
    setHtml(heroEl, hero);
    // Radar: every bus in the next 30 minutes as a dot gliding toward the stop.
    const track = body.querySelector(".rd-track"), keep = new Set();
    body.querySelector(".radar").hidden = !list.length;
    for (const a of list) {
      if (a.eta > 1800) continue;
      keep.add(a.v.trip);
      let dot = track.querySelector(`[data-j="${CSS.escape(a.v.trip)}"]`);
      if (!dot) {
        dot = document.createElement("i");
        dot.dataset.j = a.v.trip;
        dot.innerHTML = `<b>${esc(a.v.line_name)}</b>`;
        dot.style.setProperty("--c", colorOf(a));
        track.appendChild(dot);
      }
      dot.style.setProperty("--p", Math.max(0, Math.min(1, a.eta / 1800)).toFixed(4));
      dot.classList.toggle("old", !a.fresh);
    }
    track.querySelectorAll("i[data-j]").forEach(d => { if (!keep.has(d.dataset.j)) d.remove(); });
    // Everything after the first
    let html = "";
    if (c && c.visits) {
      const old = now - c.at > 45000 ? `עודכן לפני ${mins((now - c.at) / 1000)} דק׳` : "";
      if (c.err) html += `<p class="arr-msg is-err">📡 אין חיבור כרגע${old ? " · " + old : ""} <button class="link-btn" data-retry>לנסות שוב</button></p>`;
      else if (old) html += `<p class="arr-msg">${old}</p>`;
      const rest = list.slice(1);
      if (rest.length) html += `<div class="arr-head">אחר כך</div><ul class="arr-list">${rest.map(a => `<li data-j="${esc(a.v.trip)}">
          <b class="arr-line" style="--c:${colorOf(a)}">${esc(a.v.line_name)}</b>
          <span class="arr-dest">לכיוון <b>${esc(a.v.dest)}</b></span>
          <span class="arr-eta">${fmtArr(a.eta)}${a.fresh ? `<i class="live-dot"></i>` : `<em class="tag">לפי לו״ז</em>`}</span>${V2 ? `<button class="v2-remind" data-remind="${esc(a.v.trip)}" aria-label="תזכורת לצאת לקו ${esc(a.v.line_name)}">${BELL_SVG}</button>` : ""}</li>`).join("")}</ul>`;
    }
    setHtml(body.querySelector(".arr"), html);
  }

  // Line search: a wheel of lines (with a tick under the finger), or type a number.
  function buildLines(v) {
    viewHead("בחירת קו", "מסובבים את הגלגל, או מקלידים מספר");
    const box = document.createElement("div");
    box.className = "home";
    box.innerHTML = `<input class="hm-search" type="search" autocomplete="off" placeholder="מספר קו, למשל 22" aria-label="מספר קו">`;
    heroBox.appendChild(box);
    const input = box.querySelector("input");
    const order = DATA.lines.filter(l => state.lines.includes(l.id)).concat(DATA.lines.filter(l => !state.lines.includes(l.id)));
    const N = order.length, K = 9, H = 60;
    body.innerHTML = `<div class="wheel"><div class="wh-lens"></div><div class="wh-track">${Array.from({ length: N * K }, (_, k) => {
      const l = order[k % N];
      return `<div class="wh-item" data-k="${k}" style="--c:${l.color}"><b>${l.id}</b>${state.lines.includes(l.id) ? `<em>★</em>` : ""}</div>`;
    }).join("")}</div></div>
      <div class="wh-info"></div><div class="wh-dirs"></div>
      <p class="data-note">★ = הקווים שלי (מופיעים ראשונים בגלגל). קווים אחרים מופיעים בלוח ההגעות של כל תחנה.</p>`;
    const wheel = body.querySelector(".wheel"), track = body.querySelector(".wh-track"), items = [...track.children];
    wheel.addEventListener("touchstart", e => e.stopPropagation(), { passive: true }); // the wheel turns; the panel stays put
    let center = -1, endTimer = null, raf = 0;
    const lineAt = k => order[((k % N) + N) % N];
    function paint() {
      raf = 0;
      const pos = track.scrollTop / H;
      const lo = Math.max(0, Math.floor(pos) - 4), hi = Math.min(items.length - 1, Math.ceil(pos) + 4);
      for (let k = lo; k <= hi; k++) {
        const d = k - pos, a = Math.abs(d);
        items[k].style.transform = `rotateX(${(-d * 20).toFixed(1)}deg) scale(${(1 - Math.min(a, 3) * 0.13).toFixed(3)})`;
        items[k].style.opacity = Math.max(0.08, 1 - a * 0.32).toFixed(2);
        items[k].classList.toggle("is-on", a < 0.5);
      }
      const k = Math.round(pos);
      if (k !== center) {
        const first = center < 0;
        center = k;
        try { if (!first && navigator.vibrate) navigator.vibrate(4); } catch (e) {}
        showLine(lineAt(k));
      }
    }
    track.addEventListener("scroll", () => {
      if (!raf) raf = requestAnimationFrame(paint);
      clearTimeout(endTimer);
      endTimer = setTimeout(() => { // keep the wheel endless: jump back to the middle copy, invisibly
        const k = Math.round(track.scrollTop / H), mid = N * Math.floor(K / 2) + (((k % N) + N) % N);
        if (Math.abs(k - mid) >= N * 2) track.scrollTop = mid * H;
      }, 160);
    }, { passive: true });
    track.addEventListener("click", e => {
      const it = e.target.closest(".wh-item");
      if (!it) return;
      if (+it.dataset.k === center) { input.focus(); return; }
      track.scrollTo({ top: +it.dataset.k * H, behavior: "smooth" });
    });
    const turnTo = (id, smooth) => {
      const i = order.findIndex(l => l.id === id);
      if (i < 0) return;
      const base = center < 0 ? N * Math.floor(K / 2) : center - (((center % N) + N) % N);
      track.scrollTo({ top: (base + i) * H, behavior: smooth ? "smooth" : "instant" });
    };
    function showLine(l) {
      const info = body.querySelector(".wh-info"), dirs = body.querySelector(".wh-dirs"), t = T();
      info.style.setProperty("--c", l.color);
      info.innerHTML = `<span class="wi-ends">${esc(ends(l))}</span>
        <button class="ln-star${state.lines.includes(l.id) ? " is-on" : ""}" data-star="${l.id}" aria-label="שמירה בקווים שלי">★</button>`;
      dirs.innerHTML = Object.entries(l.dirs).map(([k, d]) => {
        const nx = d.departures.find(x => x > t - 60);
        return `<button data-line="${l.id}" data-dir="${k}" style="--c:${l.color}"><small>לכיוון</small><b>${esc(shortName(d.to))}</b>
          <span>${nx != null ? `יציאה הבאה ${fmtClock(nx)}` : "אין עוד יציאות היום"}</span><i>${BACK_SVG}</i></button>`;
      }).join("");
    }
    on(body, "click", e => {
      const s = e.target.closest("[data-star]");
      if (s) { toggleSaved(s.dataset.star); s.classList.toggle("is-on", state.lines.includes(s.dataset.star)); return; }
      const b = e.target.closest("[data-dir]");
      if (b) go({ v: "line", id: b.dataset.line, dir: b.dataset.dir }, "replace");
    });
    input.addEventListener("input", () => {
      const q = input.value.trim();
      const l = q && (order.find(x => x.id === q) || order.find(x => x.id.startsWith(q)) || order.find(x => x.id.includes(q)));
      if (l) turnTo(l.id, true);
      else if (q) body.querySelector(".wh-info").innerHTML = `<span class="wi-ends">אין לנו את קו ${esc(q)}. אפשר למצוא אותו בלוח ההגעות של התחנה.</span>`;
    });
    input.addEventListener("focus", () => { if (!isSide() && snap < 3) { snap = 3; applySheet(); } });
    // Start on the line I looked at last.
    requestAnimationFrame(() => requestAnimationFrame(() => { turnTo(v.start && lineById(v.start) ? v.start : state.primary && lineById(state.primary) ? state.primary : order[0].id, false); paint(); }));
  }
  function toggleSaved(id) {
    const on = !state.lines.includes(id);
    state.lines = DATA.lines.map(l => l.id).filter(x => x === id ? on : state.lines.includes(x));
    store.set("lines", state.lines);
    toast(on ? `קו ${id} נשמר בקווים שלי` : `קו ${id} הוסר מהקווים שלי`);
  }

  // Line: the route, its buses, and my stop on it.
  function buildLine(v) {
    const line = lineById(v.id), dir = dirOf(line);
    const head = viewHead(`<span class="vh-badge" style="--c:${line.color}">${BUS_SVG}${line.id}</span>${esc(shortName(dir.from))} ← ${esc(shortName(dir.to))}`, "",
      `<button class="ln-star${state.lines.includes(line.id) ? " is-on" : ""}" data-star aria-label="שמירה בקווים שלי" title="שמירה בקווים שלי">★</button>`);
    head.querySelector("[data-star]").addEventListener("click", e => { toggleSaved(line.id); e.currentTarget.classList.toggle("is-on", state.lines.includes(line.id)); });
    const seg = document.createElement("div");
    seg.className = "dir-seg dir-2";
    seg.innerHTML = Object.entries(line.dirs).map(([k, d]) => `<button data-dir="${k}" class="${k === state.dir ? "is-on" : ""}">לכיוון ${esc(shortName(d.to))}</button>`).join("");
    seg.addEventListener("click", e => {
      const b = e.target.closest("[data-dir]");
      if (!b || b.dataset.dir === v.dir) return;
      v.dir = b.dataset.dir; v.fitted = false;
      enterView();
    });
    heroBox.appendChild(seg);
    const my = document.createElement("div");
    my.className = "my";
    my.addEventListener("click", e => {
      if (e.target.closest("[data-pick]")) { startPicking(); return; }
      if (e.target.closest("[data-open]")) { const d = decisions.get(line.id); if (d && d.trip) openTripFromBus(line, d.trip); }
    });
    heroBox.appendChild(my);
    if (state.picking) { buildPicker(line, dir); return; }
    const stats = document.createElement("div");
    stats.className = "mc-stats";
    body.appendChild(stats);
    buildTimeline(line, dir, true);
  }
  function startPicking() {
    state.picking = true;
    buildSheet();
    if (!isSide()) { snap = 3; applySheet(); }
  }
  function renderLine(line, dir, d, t) {
    const my = heroBox.querySelector(".my");
    let html;
    if (state.picking) html = "";
    else if (d.mi == null) html = `<button class="btn btn-primary my-pick" data-pick>${PIN_SVG}בחירת התחנה שלי</button>
      <div class="my-hint">כדי לדעת מתי האוטובוס מגיע אליכם · אפשר גם ללחוץ על תחנה במפה</div>`;
    else {
      const s = dir.stops[d.mi];
      if (d.trip) {
        const a = arrival(dir, d.trip, d.mi, t);
        html = `<button class="my-card" data-open><span class="my-l">מגיע ל<b>${esc(s[1])}</b></span>
          <span class="my-eta">${fmtArr(a.eta)}${tagHtml(a.kind)}</span><span class="my-go">פרטי הנסיעה ›</span></button>`;
      } else {
        const nx = tomorrowFirst(dir);
        html = `<div class="my-card is-none"><span class="my-l">התחנה שלי: <b>${esc(s[1])}</b></span><span class="my-eta">אין עוד נסיעות היום</span>${nx != null ? `<span class="my-go">יציאה ראשונה מחר ${fmtClock(nx)}</span>` : ""}</div>`;
      }
      html += `<button class="link-btn my-change" data-pick>החלפת תחנה</button>`;
    }
    setHtml(my, html);
    if (rows.length) renderLineList(line, dir, d, t);
  }

  // Trip: one bus, one stop.
  function buildTrip(v) {
    const line = viewLine();
    viewHead(`<span class="vh-badge" style="--c:${line ? line.color : nameColor(v.name)}">${BUS_SVG}${esc(v.name)}</span>לכיוון ${esc(v.dest)}`, "");
    const card = document.createElement("div");
    card.className = "tc";
    card.style.viewTransitionName = "trip-card";
    setTimeout(() => { card.style.viewTransitionName = ""; }, 900);
    card.addEventListener("click", e => { if (e.target.closest("[data-pick]")) startPicking(); });
    heroBox.appendChild(card);
    if (line) {
      const trk = document.createElement("div");
      trk.className = "trk";
      trk.hidden = true;
      trk.innerHTML = `<div class="trk-bar"><div class="trk-line"><i></i></div><div class="trk-stops"></div><span class="trk-bus">${BUS_SVG}</span></div><div class="trk-txt"></div>`;
      trk.style.setProperty("--c", line.color);
      heroBox.appendChild(trk);
    }
    const acts = document.createElement("div");
    acts.className = "tc-actions";
    acts.innerHTML = `<button class="btn" data-follow>${FOLLOW_SVG}<span></span></button><button class="btn${v.plan ? " is-on" : ""}" data-plan>${CLOCK_SVG}מתי כדאי לי לצאת?</button>`;
    acts.querySelector("[data-follow]").addEventListener("click", () => { state.follow = !state.follow; syncFollow(); renderSlow(); });
    acts.querySelector("[data-plan]").addEventListener("click", () => {
      v.plan = !v.plan;
      syncGeoWatch(); drawMe();
      buildSheet(); renderSlow();
      if (v.plan && !isSide()) { snap = 2; applySheet(); }
    });
    heroBox.appendChild(acts);
    if (line && state.picking) { buildPicker(line, dirOf(line)); return; }
    if (v.plan) {
      const plan = document.createElement("div");
      plan.className = "plan";
      plan.addEventListener("click", onPlanClick);
      body.appendChild(plan);
    }
    if (line) {
      const dir = dirOf(line);
      buildTimeline(line, dir, false);
      const tt = document.createElement("details");
      tt.className = "tt";
      const t = T();
      tt.innerHTML = `<summary>לוח הזמנים המלא להיום · יציאה מ${esc(shortName(dir.from))}</summary>
        <div class="tt-grid">${dir.departures.map(x => `<span class="${x < t - 60 ? "past" : ""}">${fmtClock(x)}</span>`).join("") || "<p>אין נסיעות היום</p>"}</div>`;
      body.appendChild(tt);
    } else {
      body.insertAdjacentHTML("beforeend", `<p class="data-note">למסלול של הקו הזה אין לנו מפה, לכן מוצגים רק זמן ההגעה לתחנה ומיקום האוטובוס כשהוא ידוע.</p>`);
    }
  }
  let tripNow = null; // { eta, kind, stop } for the plan tool
  const buzzed = new Set();
  // "עוד 3 תחנות": the last stops before mine, with the bus moving along them.
  function renderStrip(sp) {
    const el = heroBox.querySelector(".trk");
    if (!el) return;
    el.hidden = !sp;
    if (!sp) return;
    const { dir, trip, mi } = sp, a = Math.max(0, mi - 6), n = mi - a || 1;
    setHtml(el.querySelector(".trk-stops"), dir.stops.slice(a, mi + 1).map((s, k) => `<i class="${a + k === mi ? "is-mine" : ""}" title="${esc(s[1])}"></i>`).join(""));
    let pos = -1;
    if (trip.phase !== "waiting") {
      const i = trip.lastIdx, j = Math.min(trip.nextIdx, dir.stops.length - 1);
      pos = trip.atIdx != null ? trip.atIdx : i + Math.max(0, Math.min(1, (trip.d - dir.stopD[i]) / ((dir.stopD[j] - dir.stopD[i]) || 1)));
    }
    const p = Math.max(0, Math.min(1, (pos - a) / n));
    el.style.setProperty("--p", p.toFixed(3));
    el.classList.toggle("far", pos < a);
    el.querySelectorAll(".trk-stops i").forEach((d, k) => d.classList.toggle("done", a + k < pos - 0.01 && a + k !== mi));
    const left = trip.atIdx === mi ? 0 : mi - Math.max(trip.lastIdx, -1);
    setHtml(el.querySelector(".trk-txt"), trip.atIdx === mi ? "האוטובוס בתחנה שלך" : trip.phase === "waiting" ? `עוד לא יצא · ${left} תחנות עד אליך`
      : left <= 1 ? "<b>התחנה הבאה היא שלך!</b>" : `עוד <b>${left}</b> תחנות עד אליך`);
  }
  function renderTrip(v, t, now) {
    const card = heroBox.querySelector(".tc"), line = viewLine();
    let html = "", canFollow = false, arriving = false, strip = null;
    tripNow = null;
    const st = v.code ? STOPS.get(v.code) : null;
    if (line) {
      const dir = dirOf(line), d = decisions.get(line.id), trip = d && d.trip;
      if (!trip) html = `<div class="tc-msg">לא מצאנו את הנסיעה הזו כרגע — ייתכן שכבר הסתיימה</div>`;
      else {
        canFollow = trip.phase !== "done";
        if (d.mi != null) {
          const a = arrival(dir, trip, d.mi, t), s = dir.stops[d.mi];
          const passed = a.eta < -30 || (trip.phase !== "waiting" && trip.lastIdx >= d.mi && trip.atIdx !== d.mi);
          html = `<div class="tc-stop">ל<b>${esc(s[1])}</b> <button class="link-btn" data-pick>החלפה</button></div>`
            + (passed ? `<div class="tc-eta is-past">האוטובוס כבר עבר בתחנה</div>` : `<div class="tc-eta">${trip.atIdx === d.mi ? "בתחנה עכשיו" : fmtArr(a.eta)}${tagHtml(a.kind)}</div>`);
          if (!passed) tripNow = { eta: Math.max(0, a.eta), kind: a.kind, stop: s };
          arriving = !passed && a.eta < 75;
          if (arriving && !buzzed.has(trip.key)) { buzzed.add(trip.key); try { navigator.vibrate && navigator.vibrate([90, 60, 90]); } catch (e) {} }
          strip = passed ? null : { dir, trip, mi: d.mi };
        } else {
          html = `<div class="tc-stop">${trip.phase === "waiting" ? `יוצא מ${esc(shortName(dir.from))} ב-${fmtClock(trip.dep + trip.delay)}` : `התחנה הבאה: <b>${esc(dir.stops[Math.min(trip.nextIdx, dir.stops.length - 1)][1])}</b>`}</div>
            <button class="btn btn-primary my-pick" data-pick>${PIN_SVG}בחירת התחנה שלי</button>`;
        }
        html += `<div class="tc-pos">${trip.phase === "waiting" ? `עוד לא יצא לדרך · יוצא ב-${fmtClock(trip.dep + trip.delay)}`
          : trip.gps ? (trip.fresh ? `<i class="live-dot"></i>מיקום האוטובוס נקלט לפני ${ago(trip.age)}` : `המיקום האחרון של האוטובוס התקבל לפני ${ago(trip.age)}`)
          : `מיקום האוטובוס אינו זמין כרגע · במפה: מיקום משוער לפי לוח הזמנים`}</div>`;
      }
    } else {
      const c = stopCache.get(v.code), a = (arrivalsAt(v.code, now) || []).find(x => x.v.trip === v.journey);
      html = st ? `<div class="tc-stop">ל<b>${esc(st.name)}</b></div>` : "";
      if (a) {
        canFollow = a.v.lat != null;
        html += `<div class="tc-eta">${fmtArr(a.eta)}${tagHtml(a.fresh ? "live" : "sched")}</div>
          <div class="tc-pos">${a.v.lat != null ? `${a.fresh ? `<i class="live-dot"></i>` : ""}מיקום האוטובוס נקלט לפני ${ago(a.age)}` : "מיקום האוטובוס אינו זמין כרגע"}</div>`;
        if (st) tripNow = { eta: Math.max(0, a.eta), kind: a.fresh ? "live" : "sched", stop: stopArr(st) };
      } else if (!c || (!c.visits && !c.err)) html += `<div class="tc-msg"><span class="spin"></span>טוען…</div>`;
      else if (!c.visits) html += `<div class="tc-msg is-err">לא הצלחנו לקבל נתונים כרגע</div>`;
      else html += `<div class="tc-msg">האוטובוס כבר עבר בתחנה, או שאין עליו מידע כרגע</div>`;
    }
    setHtml(card, (arriving ? `<div class="tc-arrive">🚌 האוטובוס מגיע!</div>` : "") + html);
    card.classList.toggle("is-arriving", arriving);
    renderStrip(strip);
    const fb = heroBox.querySelector("[data-follow]");
    if (fb) {
      fb.hidden = !canFollow || !line;
      fb.classList.toggle("is-on", state.follow);
      const ft = state.follow ? "מפסיקים לעקוב" : "מעקב אחרי האוטובוס";
      if (fb.lastElementChild.textContent !== ft) fb.lastElementChild.textContent = ft;
    }
    if (v.plan) renderPlan(v, t);
    if (line && rows.length) renderTripList(line, dirOf(line), decisions.get(line.id), t);
  }

  // ---------- "מתי כדאי לי לצאת?" (the planning tool, opened from a trip) ----------
  function renderPlan(v, t) {
    const el = body.querySelector(".plan");
    if (!el) return;
    if (!tripNow) {
      setHtml(el, `<div class="pl-q">מתי כדאי לי לצאת?</div><p class="pl-none">${v.code ? "אין כרגע זמן הגעה לתחנה הזו" : "קודם בוחרים תחנה"}</p>`);
      return;
    }
    const s = tripNow.stop, access = accessSec(s), leave = tripNow.eta - access - BUFFER, p = myPoint();
    const ans = tripNow.eta < 60 ? `<b class="pl-go">האוטובוס כבר בתחנה</b>`
      : leave > 60 ? `כדאי לצאת <b>בעוד ${mins(leave)} דק׳</b>`
      : leave > -30 ? `<b class="pl-go">כדאי לצאת עכשיו</b>`
      : `<b class="pl-late">ברגל כבר לא תספיקו לאוטובוס הזה</b>`;
    const how = state.loc.how;
    const from = how === "minutes" || !p
      ? `<span>${how !== "minutes" && !p ? "מאתר מיקום… בינתיים: " : ""}זמן ההליכה שלי</span>
         <span class="stepper"><button data-acc="1" aria-label="עוד דקה">+</button><b>${state.loc.minutes} דק׳</b><button data-acc="-1" aria-label="פחות דקה">−</button></span>`
      : `<span class="loc-ic">${how === "point" ? HOME_SVG : PIN_SVG}</span><span><b>${mins(access)} דק׳ הליכה</b> ${how === "point" ? "מהנקודה השמורה" : "מהמיקום שלך"}</span>`;
    const tgt = store.get("alertFor", null), same = tgt && tgt.code === v.code && tgt.ref === v.ref;
    const bell = !alertsOn() ? "🔕 התראה כשצריך לצאת" : same ? "🔔 התראת יציאה פועלת" : "🔔 העברת התראת היציאה לנסיעה הזו";
    setHtml(el, `<div class="pl-q">מתי כדאי לי לצאת?</div>
      <div class="pl-a">האוטובוס מגיע לתחנה <b>${tripNow.eta < 60 ? "עכשיו" : fmtArr(tripNow.eta)}</b></div>
      <div class="pl-a pl-leave">${ans}</div>
      <div class="pl-how">${[["minutes", "🚶", "דקות הליכה"], ["point", "🏠", "נקודה שמורה"], ["gps", "📍", "המיקום שלי"]]
        .map(([k, ic, tx]) => `<button data-how="${k}" class="${how === k ? "is-on" : ""}">${ic} ${tx}</button>`).join("")}</div>
      <div class="loc-row">${from}</div>
      <button class="bell-btn${alertsOn() && same ? " is-on" : ""}" data-bell>${bell}</button>`);
  }
  function onPlanClick(e) {
    const acc = e.target.closest("[data-acc]");
    if (acc) { state.loc.minutes = Math.max(1, Math.min(30, state.loc.minutes + +acc.dataset.acc)); saveLoc(); renderSlow(); return; }
    const h = e.target.closest("[data-how]");
    if (h) {
      const how = h.dataset.how;
      if (how === "point" && !state.loc.point) {
        state.pickingHome = true;
        document.body.classList.add("picking-home");
        if (!isSide()) { snap = 1; applySheet(); }
        toast("לחצו על המפה במקום שממנו יוצאים (למשל הבית)");
        return;
      }
      state.loc.how = how; saveLoc(); syncGeoWatch(); renderSlow();
      return;
    }
    if (e.target.closest("[data-bell]")) toggleAlerts();
  }

  // ---------- Stop lists along the route ----------
  function buildTimeline(line, dir, star) {
    const head = document.createElement("div");
    head.className = "tl-head";
    head.innerHTML = `<span style="color:${line.color}">תחנות הקו</span><small>${dir.stops.length} תחנות${star ? " · ★ = התחנה שלי" : ""}</small>`;
    const wrap = document.createElement("div");
    wrap.className = "tl-wrap";
    wrap.style.setProperty("--c", line.color);
    const ul = document.createElement("ul");
    ul.className = "tl" + (star ? " tl-map" : "");
    passedToggle = document.createElement("li");
    passedToggle.className = "tl-toggle";
    passedToggle.addEventListener("click", () => { state.showPassed = !state.showPassed; renderSlow(); });
    ul.appendChild(passedToggle);
    rows = dir.stops.map((s, i) => {
      const li = document.createElement("li");
      li.className = "tl-row";
      li.innerHTML = `<span class="tl-dot"></span>
        <div><div class="tl-name">${esc(s[1])}</div><div class="tl-sub">${esc(s[5])} · תחנה ${s[0]}</div></div>
        <div class="tl-eta"></div>
        ${star ? `<button class="tl-star" aria-label="קבע כתחנה שלי">★</button>` : ""}`;
      li.addEventListener("click", () => focusStop(i, false));
      const b = li.querySelector(".tl-star");
      if (b) b.addEventListener("click", e => { e.stopPropagation(); setMine(line, i); });
      ul.appendChild(li);
      return li;
    });
    wrap.append(ul);
    const note = document.createElement("p");
    note.className = "data-note";
    note.textContent = `לוח זמנים: משרד התחבורה (${DATA.date.split("-").reverse().join(".")}). מיקומים וזמני הגעה בזמן אמת: משרד התחבורה דרך curlbus.`;
    body.append(head, wrap, note);
  }

  function buildPicker(line, dir) {
    const box = document.createElement("div");
    box.className = "picker";
    box.style.setProperty("--c", line.color);
    box.innerHTML = `<div class="pk-title">בחירת התחנה שלי</div>
      <div class="pk-sub">קו ${line.id} · לכיוון ${esc(shortName(dir.to))} · אפשר גם ללחוץ על תחנה במפה</div>
      <input class="pk-search" type="search" placeholder="חיפוש לפי שם תחנה, רחוב או מספר" aria-label="חיפוש תחנה">
      <button class="btn pk-near">${PIN_SVG}לסדר לפי המרחק ממני</button>
      <button class="link-btn pk-cancel">ביטול</button>`;
    heroBox.appendChild(box);
    const list = document.createElement("ul");
    list.className = "pk-list";
    body.appendChild(list);
    let from = null;
    const draw = () => {
      const q = box.querySelector(".pk-search").value.trim();
      let items = dir.stops.map((s, i) => ({ s, i, km: from ? dist(from, stopLL(s)) / 1000 : null }))
        .filter(x => !q || x.s[1].includes(q) || String(x.s[0]).includes(q));
      if (from) items.sort((a, b) => a.km - b.km);
      list.innerHTML = items.map(x => `<li data-i="${x.i}"><span class="pk-dot"></span><span class="pk-tx"><b>${esc(x.s[1])}</b><small>${esc(x.s[5])} · תחנה ${x.s[0]}</small></span>${x.km != null ? `<span class="pk-km">${x.km < 1 ? Math.round(x.km * 1000) + " מ׳" : x.km.toFixed(1) + " ק״מ"}</span>` : ""}</li>`).join("")
        || `<li class="pk-empty">לא נמצאה תחנה</li>`;
    };
    list.addEventListener("click", e => { const li = e.target.closest("li[data-i]"); if (li) setMine(line, +li.dataset.i); });
    box.querySelector(".pk-search").addEventListener("input", draw);
    box.querySelector(".pk-cancel").addEventListener("click", () => { state.picking = false; buildSheet(); renderSlow(); });
    box.querySelector(".pk-near").addEventListener("click", () => {
      if (!navigator.geolocation) return toast("הדפדפן לא תומך במיקום");
      toast("מאתר מיקום…");
      navigator.geolocation.getCurrentPosition(pos => {
        from = [pos.coords.latitude, pos.coords.longitude];
        draw();
        toast("התחנות מסודרות לפי מרחק ממך");
      }, () => toast("לא הצלחנו לקבל מיקום — אפשר לבחור מהרשימה"), { enableHighAccuracy: true, timeout: 10000 });
    });
    draw();
  }

  function onStopClick(line, i) {
    const v = cur();
    if (v.v === "trip" || state.picking || mineIdx(line) == null) setMine(line, i);
    else focusStop(i, true);
  }
  function setMine(line, i) {
    const dir = dirOf(line);
    state.mine[ctxKey(line)] = dir.stops[i][0];
    store.set("mine", state.mine);
    const v = cur();
    if (v.v === "trip") v.code = String(dir.stops[i][0]);
    state.picking = false;
    resetSignKinds();
    buildSheet();
    renderSlow();
    pollGps().then(renderSlow);
    if (!isSide()) { snap = 1; applySheet(); }
    requestAnimationFrame(() => fitVisible(true));
  }
  const resetSignKinds = () => routes.forEach(r => r.signs.forEach(m => { const el = m.getElement && m.getElement(); if (el) el.dataset.kind = "x"; }));

  function focusStop(i, fromMap) {
    const s = dirOf(primaryLine()).stops[i];
    state.follow = false; syncFollow();
    const p = mapPadding();
    map.flyTo(stopLL(s), Math.max(map.getZoom(), 16.5), { duration: .6 });
    map.once("moveend", () => map.panBy([(p.tl[0] - p.br[0]) / 2, (p.br[1] - p.tl[1]) / 2], { animate: true }));
    const row = rows[i];
    if (row) {
      row.classList.remove("flash"); void row.offsetWidth; row.classList.add("flash");
      if (fromMap) {
        if (!isSide() && snap <= 1) { snap = 2; applySheet(); }
        row.scrollIntoView({ block: "center", behavior: "smooth" });
      }
    }
  }

  // ---------- Stop boards from the relay ----------
  let boardBusy = false;
  const v2Codes = new Set(); // set by app-v2.js: the station shown on the Home screen
  function boardCodes() {
    const codes = viewBoardCodes();
    if (V2) v2Codes.forEach(c => { if (!codes.includes(c)) codes.push(c); });
    return codes.slice(0, 16);
  }
  function viewBoardCodes() {
    const v = cur();
    if (!v) return [];
    if (v.v === "stop" || v.v === "trip") return v.code ? [v.code] : [];
    if (v.v === "home") return nearLL ? nearStops(1).map(x => x.st.code) : [];
    if (v.v === "route") {
      const from = routeFrom(v), codes = new Set();
      for (const o of v.opts || []) for (const l of o.legs) codes.add(String(l.dir.stops[l.i][0]));
      if (from) nearStops(6, from).forEach(x => codes.add(x.st.code));
      return [...codes].slice(0, 16);
    }
    if (v.v === "go") return (v.opt ? v.opt.legs : []).map(l => String(l.dir.stops[l.i][0]));
    return [];
  }
  async function pollBoard(force) {
    if (shabbatOn || DEMO || !RELAY || boardBusy) return;
    const v = cur(), codes = boardCodes();
    if (!codes.length) return;
    if (!force && codes.every(c => { const x = stopCache.get(c); return x && Date.now() - x.at < 4000; })) return;
    boardBusy = true;
    try {
      const parts = [];
      for (let i = 0; i < codes.length; i += 8) parts.push(codes.slice(i, i + 8));
      await Promise.all(parts.map(async part => {
        try {
          const res = await fetch(`${RELAY}?stops=${part.join(",")}`, { cache: "no-store" });
          if (!res.ok && res.status !== 502) throw new Error(res.status);
          storeVisits(part, await res.json());
        } catch (e) { markFailed(part); }
      }));
    } catch (e) {
      markFailed(codes);
    }
    boardBusy = false;
    renderSlow();
    if (cur() === v && v.v === "stop" && !v.fitted && stopCache.get(v.code).visits) { v.fitted = true; fitVisible(true, true); }
  }

  // ---------- "Time to leave" alerts (work while the app is open, also in the background) ----------
  const alertsOn = () => store.get("alerts", false);
  function toggleAlerts() {
    const v = cur();
    if (!v.code) { toast("קודם בוחרים תחנה"); return; }
    setAlertFor({ id: v.id || null, dir: v.dir || null, ref: v.ref, code: v.code, name: v.name });
  }
  // Same line + stop again = turn the alert off; otherwise the alert now follows this line at this stop.
  async function setAlertFor(tgt) {
    const old = store.get("alertFor", null);
    try { navigator.vibrate && navigator.vibrate(30); } catch (e) {}
    if (alertsOn() && old && old.code === tgt.code && old.ref === tgt.ref) { store.set("alerts", false); toast("🔕 התזכורת כבויה"); renderSlow(); return; }
    if ("Notification" in window && Notification.permission === "default") { try { await Notification.requestPermission(); } catch (e) {} }
    store.set("alertFor", tgt);
    store.set("alerts", true);
    alertSeeded = false;
    const st = STOPS.get(tgt.code), ok = "Notification" in window && Notification.permission === "granted";
    toast(`🔔 נזכיר לכם לצאת לקו ${tgt.name} ב${st ? st.name : "תחנה"} (לפי ${state.loc.how === "minutes" ? state.loc.minutes + " דק׳ הליכה" : "המרחק שלכם"}).`
      + (ok ? " עובד כל עוד האפליקציה פתוחה, גם ברקע." : " ההתראות חסומות בדפדפן — נרטט ונציג הודעה כשהאפליקציה פתוחה."));
    renderSlow();
  }
  function notify(title, text, onScreenToo) {
    try { if (navigator.vibrate) navigator.vibrate([300, 150, 300]); } catch (e) {}
    if (!document.hidden || !("Notification" in window) || Notification.permission !== "granted") { if (onScreenToo || document.hidden) toast(`${title} · ${text}`, "go"); return; }
    const opts = { body: text, icon: "icon-192.png", tag: "leave", renotify: true, vibrate: [300, 150, 300] };
    const fallback = () => { try { new Notification(title, opts); } catch (e) {} };
    if (navigator.serviceWorker) navigator.serviceWorker.getRegistration().then(r => r ? r.showNotification(title, opts) : fallback()).catch(fallback);
    else fallback();
  }
  // The next bus of the alert's line at the alert's stop.
  function alertNext(tgt, t) {
    const line = tgt.id && lineById(tgt.id), dir = line && line.dirs[tgt.dir];
    if (dir) {
      const mi = dir.stops.findIndex(s => String(s[0]) === tgt.code);
      if (mi < 0) return null;
      const trips = tripsFor(dir, t), x = nextAt(dir, trips, mi, t);
      return x ? { eta: arrival(dir, x, mi, t).eta, key: x.key } : null;
    }
    const a = (arrivalsAt(tgt.code) || []).find(a => String(a.v.line) === tgt.ref);
    return a ? { eta: a.eta, key: a.v.trip } : null;
  }
  const alertDirs = () => {
    const tgt = alertsOn() && store.get("alertFor", null), line = tgt && tgt.id && lineById(tgt.id);
    return line && line.dirs[tgt.dir] ? [line.dirs[tgt.dir]] : [];
  };
  const alerted = new Set();
  let alertSeeded = false;
  function checkAlerts() {
    const tgt = store.get("alertFor", null);
    if (!alertsOn() || !tgt || DEMO && !params.has("alerts")) return;
    const st = STOPS.get(tgt.code), t = T(), n = st && alertNext(tgt, t);
    if (!n) return;
    const access = accessSec(stopArr(st)), leave = n.eta - access - BUFFER, k = `${tgt.ref}|${tgt.code}|${n.key}`;
    const due = [];
    if (leave <= 150 && leave > 30) due.push([k + "|soon", `עוד ${mins(leave)} דק׳ יוצאים`, `קו ${tgt.name} יגיע ל${st.name} ב-${fmtClock(t + n.eta)}`, true]);
    if (leave <= 30 && n.eta > access * 0.6) due.push([k + "|go", "צאו עכשיו!", `קו ${tgt.name} מגיע ל${st.name} בעוד ${mins(n.eta)} דק׳`, true]);
    for (const [key, title, text, onScreen] of due) {
      if (alerted.has(key)) continue;
      alerted.add(key);
      if (alertSeeded) notify(title, text, onScreen); // nothing on the first check: the user is already looking
    }
    alertSeeded = true;
  }

  // ---------- Rendering ----------
  function renderSlow() {
    if (V2 && window.KA_V2) window.KA_V2.tick();
    const t = T(), v = cur();
    if (!v || v !== builtFor) return;
    decisions = new Map(mapLines().map(id => [id, focusFor(lineById(id), t)]));
    for (const id of mapLines()) {
      const line = lineById(id), dir = dirOf(line), d = decisions.get(id), r = routes.get(id), trip = d.trip;
      if (!r) continue;
      const showProgress = v.v === "trip" && !!trip;
      const p = pointAt(dir, !showProgress || trip.phase === "waiting" ? 0 : trip.d);
      r.passedLine.setLatLngs(showProgress && trip.phase !== "waiting" ? dir.shape.slice(0, p.seg + 1).concat([p.ll]) : []);
      r.aheadLine.setLatLngs(showProgress ? [p.ll].concat(dir.shape.slice(p.seg + 1)) : dir.shape);
      r.arrows.forEach(a => a.m.setOpacity(!showProgress || a.d > trip.d ? 1 : 0));
      r.trail.forEach((tl, k) => tl.setLatLngs(trip && trip.phase === "moving" ? sliceRoute(dir, trip.d - 60 * (4 - k), trip.d - 60 * (3 - k)) : []));
      r.gpsLink.setLatLngs([]);
      if (r.nextRing) {
        if (showProgress && trip.nextIdx < dir.stops.length && trip.phase !== "done") r.nextRing.setLatLng(stopLL(dir.stops[trip.nextIdx])).setOpacity(1);
        else r.nextRing.setOpacity(0);
      }
      paintSigns(line, d, t);
    }
    document.getElementById("clockTime").textContent = fmtClock(t);
    const now = Date.now();
    renderExtra(now);
    const line = viewLine();
    if (v.v === "home") renderHome(now);
    else if (v.v === "route") { renderRoute(v, now); routeBuses(v, now); }
    else if (v.v === "go") renderGo(v, now);
    else if (v.v === "stop") renderStop(v, now);
    else if (v.v === "line" && line) renderLine(line, dirOf(line), decisions.get(line.id), t);
    else if (v.v === "trip") renderTrip(v, t, now);
  }

  function railChips(trips) {
    while (chips.length < trips.length) {
      const c = document.createElement("div");
      c.className = "tl-bus";
      c.innerHTML = vehSvg(primaryLine().color);
      rows[0].parentElement.parentElement.appendChild(c);
      chips.push(c);
    }
    chips.forEach((c, k) => { c.hidden = k >= trips.length; });
    const dir = dirOf(primaryLine());
    const rowMid = i => rows[i].offsetTop + rows[i].offsetHeight / 2 - 18;
    trips.forEach((trip, k) => {
      let top;
      if (trip.phase === "waiting") top = rowMid(0);
      else if (trip.phase === "done") top = rowMid(rows.length - 1);
      else if (trip.atIdx != null) top = rowMid(trip.atIdx);
      else {
        const a = trip.lastIdx, b = Math.min(trip.nextIdx, rows.length - 1);
        const f = (trip.e - dir.off[a]) / ((dir.off[b] - dir.off[a]) || 1);
        top = rowMid(a) + (rowMid(b) - rowMid(a)) * Math.max(0, Math.min(1, f));
      }
      chips[k].style.top = top + "px";
      chips[k].classList.toggle("est", !trip.fresh);
      chips[k].classList.toggle("standing", trip.stillFor != null && trip.stillFor >= 10);
    });
  }
  const etaCell = (fresh, main, small) => `${fresh ? `<span class="rt"><i></i><i></i></span>` : `<span class="est-ic">${CLOCK_SVG}</span>`}${main}<small>${small}</small>`;

  // Trip screen: this one bus, stop by stop (same prediction as the header at the chosen stop).
  function renderTripList(line, dir, d, t) {
    const mi = d.mi, trip = d.trip;
    const isPassed = i => !trip || trip.phase === "done" || (trip.phase !== "waiting" && i <= trip.lastIdx && i !== trip.atIdx);
    const passedCount = rows.filter((_, i) => isPassed(i)).length;
    rows.forEach((row, i) => {
      const passed = isPassed(i);
      row.classList.toggle("passed", passed);
      row.classList.toggle("collapsed", passed && !state.showPassed && i < passedCount - 1 && i !== mi);
      row.classList.toggle("mine", i === mi);
      row.classList.toggle("next", !!trip && i === trip.nextIdx && trip.phase !== "done");
      let html = "✓";
      if (trip && !passed) {
        const a = i === mi ? arrival(dir, trip, i, t) : { eta: etaAt(dir, trip, i, t), kind: trip.fresh ? "live" : "est" };
        html = trip.atIdx === i ? `${trip.fresh ? `<span class="rt"><i></i><i></i></span>` : ""}כאן${trip.stillFor != null && trip.stillFor >= 10 ? `<small>עומד ${fmtDur(trip.stillFor)}</small>` : ""}`
          : etaCell(a.kind === "live", fmtEta(a.eta), fmtClock(t + a.eta));
      }
      setHtml(row.querySelector(".tl-eta"), html);
    });
    passedToggle.hidden = passedCount < 2;
    passedToggle.textContent = state.showPassed ? "הסתר תחנות שעברו" : passedCount === 2 ? "תחנה אחת שעברה" : `${passedCount - 1} תחנות שעברו`;
    railChips(trip ? [trip] : []);
  }

  // Line screen: for each stop, the next bus to reach it.
  function renderLineList(line, dir, d, t) {
    passedToggle.hidden = true;
    rows.forEach((row, i) => {
      let best = null, be = Infinity;
      for (const x of d.trips) { if (x.unseen) continue; const e = etaAt(dir, x, i, t); if (e > -20 && e < be) { be = e; best = x; } }
      let fresh = best && best.fresh;
      if (i === d.mi && d.trip) { const a = arrival(dir, d.trip, i, t); best = d.trip; be = a.eta; fresh = a.kind === "live"; }
      row.classList.remove("passed", "collapsed");
      row.classList.toggle("mine", i === d.mi);
      row.classList.toggle("next", !!best && be < 90);
      setHtml(row.querySelector(".tl-eta"), !best ? "—"
        : etaCell(fresh, best.atIdx === i ? "כאן" : be > 5940 ? fmtClock(t + be) : fmtEta(be),
          best.stillFor != null && best.stillFor >= 10 && (best.atIdx === i || (best.atIdx == null && best.nextIdx === i)) ? `עומד ${best.atIdx === i ? "" : "בדרך "}${fmtDur(best.stillFor)}` : fmtClock(t + be)));
    });
    const active = d.trips.filter(x => isActive(x) && !x.unseen);
    railChips(active);
    const stats = body.querySelector(".mc-stats");
    if (stats) {
      const live = active.filter(x => x.fresh).length;
      const nextDep = dir.departures.find(x => x > t);
      setHtml(stats, (active.length
        ? `<span><b>${active.length}</b> ${active.length === 1 ? "אוטובוס" : "אוטובוסים"} בדרך</span><span class="mc-live"><i class="lg-live"></i>${live} בזמן אמת</span>${active.length - live ? `<span><i class="lg-est"></i>${active.length - live} משוערים</span>` : ""}`
        : `<span>אין כרגע אוטובוס בדרך</span>`) + (nextDep != null ? `<span>יציאה הבאה מ${esc(shortName(dir.from))} ${fmtClock(nextDep)}</span>` : `<span>אין עוד יציאות היום</span>`));
    }
  }

  // Slide the bus label sideways so it stays inside the visible map (not under the panel, not off screen).
  function placeCallout(veh, ll) {
    const cal = veh.querySelector(".veh-callout"), w = cal.offsetWidth;
    if (!w) return;
    const x = map.latLngToContainerPoint(ll).x;
    let lo = 8, hi = window.innerWidth - 8;
    if (isSide() && !panelHidden()) {
      const r = sheet.getBoundingClientRect();
      if (root.classList.contains("side-left")) lo = r.right + 8; else hi = r.left - 8;
    }
    let shift = 0;
    if (x - w / 2 < lo) shift = lo - (x - w / 2);
    else if (x + w / 2 > hi) shift = hi - (x + w / 2);
    shift = Math.round(Math.max(14 - w / 2, Math.min(w / 2 - 14, shift)));
    if (cal._shift !== shift) { cal._shift = shift; cal.style.setProperty("--shift", shift + "px"); }
  }

  function renderFast() {
    const t = T();
    const seen = new Set();
    let followLL = null;
    for (const id of mapLines()) {
      const line = lineById(id), dir = dirOf(line), d = decisions.get(id);
      if (!d) continue;
      const primary = true;
      const focusKey = d.trip ? d.trip.key : null;
      const active = tripsFor(dir, t).filter(x => (isActive(x) && !x.unseen) ||
        (x.key === focusKey && x.phase === "waiting" && -x.e < 1800));
      for (const trip of active) {
        const key = `${id}|${trip.key}`;
        seen.add(key);
        let v = vehicles.get(key);
        if (!v) {
          const marker = L.marker(pointAt(dir, trip.d).ll, {
            pane: "buses",
            icon: L.divIcon({
              className: "", iconSize: [160, 160], iconAnchor: [80, 80],
              html: `<div class="veh" style="--c:${line.color}">
                <div class="veh-ground"></div>
                <div class="veh-rot">${vehSvg(line.color)}</div>
                <span class="veh-badge"></span>
                <div class="veh-callout"><b>${line.id}</b><span class="veh-src"></span><span class="veh-text"></span></div>
              </div>`
            })
          }).on("click", () => openTripFromBus(line, trip)).addTo(vehLayer);
          v = { marker, ghost: null, hdg: null };
          vehicles.set(key, v);
        }
        // Estimated position, eased so a new fix makes the bus glide rather than jump (big corrections still snap).
        const nowMs = performance.now();
        if (v.pos == null || Math.abs(trip.d - v.pos) > 400) v.pos = trip.d;
        else v.pos += (trip.d - v.pos) * Math.min(1, (nowMs - (v.at || nowMs)) / 1000 * 2.5);
        v.at = nowMs;
        const pos = v.pos;
        const ll = pointAt(dir, pos).ll;
        v.marker.setLatLng(ll);
        const target = headingAt(dir, pos);
        if (v.hdg == null) v.hdg = target;
        v.hdg += (((target - v.hdg + 540) % 360) - 180) * 0.12;
        const isFocus = primary && trip.key === focusKey;
        // No bus in focus (no stop chosen yet): every bus gets a small label with how fresh its position is.
        const labeled = !focusKey;
        if (isFocus) followLL = ll;
        const el = v.marker.getElement();
        if (el) {
          const veh = el.firstElementChild;
          veh.querySelector(".veh-rot").style.transform = `rotate(${v.hdg}deg)`;
          veh.classList.toggle("is-stopped", trip.phase !== "moving");
          veh.classList.toggle("minor", !isFocus);
          veh.classList.toggle("labeled", labeled);
          veh.classList.toggle("is-live", trip.fresh && !DEMO);
          veh.classList.toggle("is-stale", !!trip.gps && !trip.fresh && !DEMO);
          veh.classList.toggle("is-est", !trip.gps && !DEMO); // timetable only: see-through, dashed ring
          v.marker.setZIndexOffset(isFocus ? 1000 : primary ? 500 : 0);
          if (isFocus || labeled) {
            const waiting = trip.phase === "waiting";
            // Just one short fact: when it was last picked up (or when it leaves / that it's by timetable).
            const txt = waiting ? `יוצא ב-${fmtClock(trip.dep + trip.delay)}`
              : trip.gps ? `נקלט לפני ${ago(trip.age)}` : isFocus ? "לפי לוח זמנים" : "";
            const el2 = veh.querySelector(".veh-text");
            if (el2.textContent !== txt) el2.textContent = txt;
            placeCallout(veh, ll);
            const src = DEMO ? "הדגמה" : "";
            const el3 = veh.querySelector(".veh-src");
            if (el3.textContent !== src) el3.textContent = src;
          }
        }
      }
    }
    for (const [key, v] of vehicles) if (!seen.has(key)) { vehLayer.removeLayer(v.marker); if (v.ghost) vehLayer.removeLayer(v.ghost); vehicles.delete(key); }

    if (state.follow && followLL) {
      const target = map.latLngToContainerPoint(followLL);
      const p = mapPadding(), size = map.getSize();
      const cx = (p.tl[0] + size.x - p.br[0]) / 2, cy = (p.tl[1] + size.y - p.br[1]) / 2;
      const dx = target.x - cx, dy = target.y - cy;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) map.panBy([dx * 0.08, dy * 0.08], { animate: false });
    }
  }

  // ---------- UI wiring ----------
  const toastEl = document.getElementById("toast");
  let toastTimer;
  function toast(msg, tone) {
    toastEl.textContent = msg;
    toastEl.className = "toast show " + (tone || "");
    if (navigator.vibrate && tone) navigator.vibrate([120, 60, 120]);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 5000);
  }

  const ends = l => { const d = l.dirs.to || Object.values(l.dirs)[0]; return `${shortName(d.from)} ↔ ${shortName(d.to)}`; };

  const clockBtn = document.getElementById("clock");
  clockBtn.classList.toggle("is-live", !DEMO);
  document.getElementById("clockSpeed").textContent = DEMO ? "×" + SPEEDS[0] : "חי";
  clockBtn.addEventListener("click", () => {
    if (!DEMO) return;
    state.speedIdx = (state.speedIdx + 1) % SPEEDS.length;
    document.getElementById("clockSpeed").textContent = "×" + SPEEDS[state.speedIdx];
  });

  const fabFollow = document.getElementById("fabFollow");
  function syncFollow() {
    fabFollow.setAttribute("aria-pressed", String(state.follow));
    if (state.follow) map.setZoom(Math.max(map.getZoom(), 16));
  }
  fabFollow.addEventListener("click", () => { state.follow = !state.follow; syncFollow(); });
  document.getElementById("fabFit").addEventListener("click", () => { state.follow = false; syncFollow(); fitVisible(false); });
  map.on("dragstart", () => { if (state.follow) { state.follow = false; syncFollow(); } });
  map.on("click", e => {
    if (!state.pickingHome) return;
    state.pickingHome = false;
    document.body.classList.remove("picking-home");
    state.loc = Object.assign(state.loc, { how: "point", point: [e.latlng.lat, e.latlng.lng] });
    saveLoc(); syncGeoWatch(); renderSlow();
    toast("הנקודה נשמרה · זמן ההליכה לתחנה מחושב ממנה");
  });
  window.addEventListener("resize", () => { applyDensity(); applySheet(); });

  const relayout = () => { applyLayout(); applyPanel(); applySheet(); setTimeout(() => { map.invalidateSize(); applySheet(); fitVisible(true); }, 320); };
  sideMQ.addEventListener("change", relayout);

  // ---------- Settings popover ----------
  const viewPop = document.getElementById("viewPop"), btnView = document.getElementById("btnView");
  const prefOf = key => key === "rotate" ? (store.get("pref.rotate", "auto")) : store.get("pref." + key, "auto");
  const syncViewPop = () => {
    viewPop.querySelectorAll(".vp-opts").forEach(g => {
      const cur = prefOf(g.dataset.pref);
      g.querySelectorAll("button").forEach(b => b.classList.toggle("is-on", b.dataset.val === cur));
    });
  };
  function openSettings(section) {
    viewPop.hidden = false;
    btnView.setAttribute("aria-expanded", "true");
    syncViewPop();
    const el = section && viewPop.querySelector(`[data-section="${section}"]`);
    if (el) el.scrollIntoView({ block: "nearest" });
  }
  const closeSettings = () => { viewPop.hidden = true; btnView.setAttribute("aria-expanded", "false"); };
  btnView.addEventListener("click", e => { e.stopPropagation(); viewPop.hidden ? openSettings() : closeSettings(); });
  viewPop.addEventListener("click", e => {
    e.stopPropagation();
    const b = e.target.closest("button[data-val]");
    if (!b) return;
    const key = b.closest(".vp-opts").dataset.pref, val = b.dataset.val;
    if (key === "rotate") { setRotation(val); syncViewPop(); return; }
    if (key === "theme") { store.set("pref.theme", val); syncViewPop(); applyTheme(); return; }
    if (key === "uiTheme") { store.set("pref.uiTheme", val); syncViewPop(); applyTheme(); return; }
    store.set("pref." + key, val);
    syncViewPop();
    if (key === "layout") relayout();
    else { applyDensity(); setTimeout(relayout, 60); }
  });
  document.addEventListener("click", () => { if (!viewPop.hidden) closeSettings(); });

  // ---------- Rotation (works even with the phone's rotation lock on, in full screen) ----------
  const canLock = !!(screen.orientation && screen.orientation.lock);
  async function setRotation(val) {
    store.set("pref.rotate", val);
    if (!canLock) { toast("המכשיר לא מאפשר לסובב מתוך האתר"); return; }
    try {
      if (val === "auto") { screen.orientation.unlock(); return; }
      if (!isFs()) { enterFs(); await new Promise(r => setTimeout(r, 350)); }
      await screen.orientation.lock(val);
    } catch (e) {
      toast("הסיבוב עובד רק במסך מלא · לחצו על \"חזרה למסך מלא\" ונסו שוב");
    }
  }
  document.getElementById("fabRotate").addEventListener("click", () => {
    const portrait = (screen.orientation ? screen.orientation.type : (innerHeight > innerWidth ? "portrait" : "landscape")).startsWith("portrait");
    setRotation(portrait ? "landscape" : "portrait");
  });
  if (!canLock) document.getElementById("fabRotate").hidden = true;

  // ---------- Full screen: tap to start, deliberate long-press to leave ----------
  const splash = document.getElementById("splash");
  const fsPill = document.getElementById("fsPill");
  const fsSupported = !!(root.requestFullscreen || root.webkitRequestFullscreen);
  const isInstalled = matchMedia("(display-mode: fullscreen), (display-mode: standalone)").matches || navigator.standalone;
  const isFs = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  let leavingOnPurpose = false;
  function enterFs() {
    const req = root.requestFullscreen || root.webkitRequestFullscreen;
    if (req) Promise.resolve(req.call(root, { navigationUI: "hide" })).then(() => {
      const r = store.get("pref.rotate", "auto");
      if (canLock && r !== "auto") screen.orientation.lock(r).catch(() => {});
    }).catch(() => {});
  }
  function finishSplash() {
    splash.remove();
    map.invalidateSize();
    applySheet();
    fitVisible(true);
  }
  if (V2) finishSplash();
  else if (isInstalled) {
    splash.querySelector(".sp-go").hidden = true;
    setTimeout(finishSplash, Math.max(0, 3000 - performance.now()));
  } else {
    splash.querySelector(".sp-go").addEventListener("click", () => {
      enterFs();
      finishSplash();
    }, { once: true });
  }
  const onFsChange = () => {
    fsPill.hidden = V2 || isFs() || leavingOnPurpose || !fsSupported || isInstalled || document.body.contains(splash);
    syncFsToggle();
    if (!isFs()) leavingOnPurpose = false;
    setTimeout(() => { map.invalidateSize(); applySheet(); }, 200);
  };
  document.addEventListener("fullscreenchange", onFsChange);
  document.addEventListener("webkitfullscreenchange", onFsChange);
  fsPill.addEventListener("click", enterFs);

  // V2 Settings: one plain button to enter or leave full screen.
  const fsToggle = document.getElementById("fsToggle");
  function syncFsToggle() {
    if (!fsToggle) return;
    fsToggle.hidden = !fsSupported || isInstalled;
    fsToggle.querySelector("span").textContent = isFs() ? "יציאה ממסך מלא" : "מסך מלא";
  }
  if (fsToggle) {
    fsToggle.addEventListener("click", e => {
      e.stopPropagation();
      if (isFs()) { const exit = document.exitFullscreen || document.webkitExitFullscreen; if (exit) exit.call(document); }
      else enterFs();
    });
    syncFsToggle();
  }
  const holdBtn = document.getElementById("fsExit");
  holdBtn.hidden = V2 || !fsSupported || isInstalled;
  let holdTimer = null;
  const holdStart = e => {
    e.preventDefault();
    holdBtn.classList.add("holding");
    holdTimer = setTimeout(() => {
      holdBtn.classList.remove("holding");
      leavingOnPurpose = true;
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit && isFs()) exit.call(document);
      closeSettings();
      toast("יצאתם ממסך מלא · אפשר לחזור מהכפתור למעלה");
      setTimeout(() => { fsPill.hidden = false; }, 400);
    }, 1500);
  };
  const holdCancel = () => { clearTimeout(holdTimer); holdBtn.classList.remove("holding"); };
  holdBtn.addEventListener("pointerdown", holdStart);
  ["pointerup", "pointerleave", "pointercancel"].forEach(ev => holdBtn.addEventListener(ev, holdCancel));

  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});

  // Phones resume a suspended page instead of reloading it, so check for a newly published version on return.
  const APP_V = (document.querySelector('script[src*="main.js"]').src.match(/v=(\d+)/) || [])[1];
  async function checkUpdate() {
    if (DEMO || !APP_V || location.protocol !== "https:") return;
    try {
      const html = await (await fetch("index.html", { cache: "no-store" })).text();
      const v = (html.match(/main\.js\?v=(\d+)/) || [])[1];
      if (v && v !== APP_V) location.reload();
    } catch (e) { /* offline: keep running */ }
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) checkUpdate(); });
  addEventListener("pageshow", e => { if (e.persisted) checkUpdate(); });
  setInterval(checkUpdate, 15 * 60000);
  setInterval(() => { if (applyDay()) renderSlow(); }, 60000);

  // ---------- Shabbat: the app rests from candle lighting until Shabbat (or the holiday) ends ----------
  function checkShabbat() {
    const info = shabbatInfo();
    if (!info) { if (shabbatOn) location.reload(); return; }
    let el = document.getElementById("shabbat");
    if (!el) {
      el = document.createElement("div");
      el.id = "shabbat"; el.className = "shabbat";
      el.innerHTML = `<div class="sb-glow"></div>
        <div class="sb-candles" aria-hidden="true">
          <div class="sb-candle"><i class="sb-flame"></i><b></b></div>
          <div class="sb-candle"><i class="sb-flame"></i><b></b></div>
        </div>
        <h1 class="sb-title"></h1>
        <p class="sb-sub"></p>
        <p class="sb-back"></p>`;
      document.body.appendChild(el);
      if (document.body.contains(splash)) splash.remove();
    }
    shabbatOn = true;
    const name = info.chag ? "חג" : "שבת";
    el.querySelector(".sb-title").textContent = info.chag ? "חג שמח" : "שבת שלום";
    el.querySelector(".sb-sub").textContent = `האפליקציה שומרת ${name} ונחה עד צאת ה${name}`;
    const when = info.days === 0 ? "היום" : info.days === 1 ? (info.chag ? "מחר" : "במוצאי שבת") : "בעוד " + info.days + " ימים";
    el.querySelector(".sb-back").textContent = `נחזור לפעול ${when} ב-${fmtClock(info.until)}`;
  }

  // ---------- Loop ----------
  let last = performance.now(), slowAcc = 0;
  function tick(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (DEMO) state.simT += dt * SPEEDS[state.speedIdx];
    renderFast();
    slowAcc += dt;
    if (slowAcc > 0.25) { slowAcc = 0; renderSlow(); }
    requestAnimationFrame(tick);
  }

  updateZoomClasses();
  applyTheme();
  setInterval(applyTheme, 60000);
  checkShabbat();
  setInterval(checkShabbat, 30000);
  syncGeoWatch();
  // First screen: the saved stop's board; an existing user starts from the stop chosen for the active line;
  // a new user starts by finding a stop.
  (function firstView() {
    if (store.get("alerts", false) && !store.get("alertFor", null)) { // alerts from the old "when to leave" screen
      const l = lineById(state.primary), m = l && state.mine[`${l.id}|${state.dir}`];
      if (m != null && l.dirs[state.dir]) store.set("alertFor", { id: l.id, dir: state.dir, ref: String(l.dirs[state.dir].line_ref), code: String(m), name: l.id });
    }
    let code = state.stop;
    if (code == null) {
      const l = lineById(state.primary), m = l && state.mine[`${l.id}|${state.dir}`];
      if (m != null) code = String(m);
    }
    if (V2) nav.push({ v: "map" }); // V2: the Map screen waits on its idle card; app-v2.js shows Home first
    else if (true) nav.push({ v: "home" }); // the app starts with "לאן נוסעים?"
    else if (code != null && STOPS.has(String(code))) {
      state.stop = String(code); store.set("stop", state.stop);
      nav.push({ v: "stop", code: state.stop, filter: [] });
    } else nav.push({ v: "home" });
  })();
  enterView();
  booted = true;
  if (V2) {
    // Read-mostly API for app-v2.js. Everything below is the engine's own logic; the shell only draws it.
    window.KA_CORE = {
      DATA, STOPS, PLACE_KINDS, POPULAR, state, store,
      lineById, esc, T, fmtClock, mins, fmtArr, fmtDist, walkMin, stopSide, visitColor, toast, v2Svg,
      near: () => nearLL, locateMe, nearStops,
      arrivalsAt, schedUpcoming, board: code => stopCache.get(String(code)) || null,
      watchStops(codes) {
        const want = [...new Set(codes.map(String))].filter(c => STOPS.has(c));
        const same = want.length === v2Codes.size && want.every(c => v2Codes.has(c));
        if (same) return;
        v2Codes.clear(); want.forEach(c => v2Codes.add(c));
        pollBoard(true);
      },
      places, placeLabel, savePlace, findAddress,
      favStops: favs, setFavStop: setFav,
      toggleLine: toggleSaved,
      remind(code, journey) {
        const a = (arrivalsAt(code) || []).find(x => x.v.trip === journey);
        if (!a) return false;
        const r = REF.get(String(a.v.line));
        setAlertFor({ id: r ? r.line.id : null, dir: r ? r.dirKey : null, ref: String(a.v.line), code: String(code), name: a.v.line_name });
        return true;
      },
      reminder: () => (alertsOn() ? store.get("alertFor", null) : null),
      // Map screen entry points: each starts a fresh map context, so the Map tab always shows what was asked for.
      mapIdle: () => { if (!cur() || cur().v !== "map" || nav.length > 1) go({ v: "map" }, "reset"); },
      mapStop: code => { go({ v: "map" }, "reset"); openStop(String(code)); },
      mapTrip(code, journey) {
        go({ v: "map" }, "reset"); openStop(String(code));
        const a = (arrivalsAt(code) || []).find(x => x.v.trip === journey);
        if (a) openTripFromVisit(String(code), a.v);
      },
      mapLine(id, dir) {
        go({ v: "line", id, dir }, "reset");
        // With the location known and no stop chosen on this line yet, start from the nearest stop on it (within 1.5 km),
        // so the screen can show a countdown right away. The user can still change it.
        const line = lineById(id);
        if (!line || mineIdx(line) != null || !nearLL) return;
        const stops = dirOf(line).stops;
        let bi = -1, bd = 1500;
        stops.forEach((st, i) => { if (i === stops.length - 1) return; const d = dist(nearLL, stopLL(st)); if (d < bd) { bd = d; bi = i; } });
        if (bi >= 0) setMine(line, bi);
      },
      mapRoute: to => go({ v: "route", to }, "reset"),
      mapShown() { map.invalidateSize(); applySheet(); fitVisible(true); },
      openSettings: () => openSettings(),
      applyTheme, uiTheme,
      shabbat: () => shabbatOn,
    };
    document.dispatchEvent(new Event("ka-core-ready"));
  }
  setInterval(() => { if (!document.hidden || alertsOn()) pollGps().then(renderSlow); }, POLL_MS);
  setInterval(() => { if (!document.hidden) pollBoard(); }, 10000);
  setInterval(checkAlerts, 5000);
  let hiddenAt = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    pollGps().then(renderSlow); pollBoard();
  });
  requestAnimationFrame(tick);
})();
