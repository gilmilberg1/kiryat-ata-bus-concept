(function () {
  "use strict";

  const DATA = window.KA_DATA;
  const params = new URLSearchParams(location.search);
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
  const POLL_MS = 10000;  // the live feed refreshes about every 30 s and the relay caches 15 s: asking more often gains nothing
const GPS_FRESH = 240, GPS_STALE = 720; // seconds: LIVE only if the fix is this recent; older fixes are ignored

  const BUS_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" fill="currentColor" d="M7 2h10a3 3 0 0 1 3 3v11.5a1.5 1.5 0 0 1-1 1.41V20a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1v-1.5H8V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-2.09a1.5 1.5 0 0 1-1-1.41V5a3 3 0 0 1 3-3zM6.5 5.5v5.5h11V5.5zM8 13.5a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5zm8 0a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5z"/></svg>`;
  const PERSON_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M13.5 5.5c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zM9.8 8.9L7 23h2.1l1.8-8 2.1 2v6h2v-7.5l-2.1-2 .6-3C14.8 12 16.8 13 19 13v-2c-1.9 0-3.5-1-4.3-2.4l-1-1.6c-.4-.6-1-1-1.7-1-.3 0-.5.1-.8.1L6 8.3V13h2V9.6l1.8-.7"/></svg>`;
  const CAR_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.5 16c-.83 0-1.5-.67-1.5-1.5S5.67 13 6.5 13s1.5.67 1.5 1.5S7.33 16 6.5 16zm11 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM5 11l1.5-4.5h11L19 11H5z"/></svg>`;
  const PIN_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"/></svg>`;
  const HOME_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3 2 12h3v8h5v-6h4v6h5v-8h3z"/></svg>`;
  const CLOCK_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 10.6 3.2 1.9-.8 1.3L11 13.2V7h2z"/></svg>`;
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
  const ilPart = (opt) => new Intl.DateTimeFormat("en-US", Object.assign({ timeZone: "Asia/Jerusalem" }, opt)).format(new Date());
  const ilDow = () => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(ilPart({ weekday: "short" }));
  // Approximate sunrise / sunset in Haifa (local clock hours) per month: for night mode and Shabbat.
  const SUN = [[6.67, 17.0], [6.42, 17.42], [6.0, 18.0], [6.25, 19.17], [5.75, 19.5], [5.58, 19.75], [5.75, 19.75], [6.08, 19.33], [6.42, 18.75], [6.6, 18.0], [6.08, 16.75], [6.5, 16.67]];
  const sunNow = () => SUN[(+ilPart({ month: "numeric" }) || 1) - 1];
  // The stored timetable is a weekday one. From Friday afternoon to Saturday night buses don't run;
  // only buses that are really on the road (live GPS) are shown then.
  function shabbatNow(t) {
    if (params.has("shabbat")) return true;
    if (DEMO) return false;
    const dow = ilDow(), set = sunNow()[1] * 3600;
    return (dow === 5 && t > set - 5400) || (dow === 6 && t < set + 3600);
  }
  const tomorrowWord = () => ilDow() === 5 ? "אחרי השבת" : "מחר";

  const lineById = id => DATA.lines.find(l => l.id === id);
  const validIds = ids => (Array.isArray(ids) ? ids : []).filter(lineById);
  const state = {
    lines: validIds(store.get("lines", null)).length ? validIds(store.get("lines")) : ["21"],
    primary: store.get("primary", "21"),
    dir: store.get("dir", "to"),
    mode: store.get("mode", "plan"),       // "plan" = when to leave, "map" = just lines and buses
    mine: store.get("mine", {}),
    loc: Object.assign({ how: "minutes", minutes: store.get("access", 5), point: null }, store.get("loc", {})),
    gpsPos: null,
    speedIdx: 0,
    simT: DEMO ? (DEMO_T != null ? DEMO_T : 7 * 3600 + 50 * 60) : nowIL(),
    follow: false,
    showPassed: false,
    picking: false,
    pickingHome: false,
    onWay: null,                           // "I'm on my way" mode: { since } while walking to the stop
    lastTone: null,
    gps: new Map()                         // line_ref -> { trips: Map(dep -> fix), at, error }
  };
  if (!state.lines.includes(state.primary)) state.primary = state.lines[0];
  const T = () => DEMO ? state.simT : nowIL();
  const primaryLine = () => lineById(state.primary);
  const dirOf = line => line.dirs[state.dir] || line.dirs.to || Object.values(line.dirs)[0];
  const ctxKey = line => `${line.id}|${state.dir}`;
  const mineIdx = line => {
    const code = state.mine[ctxKey(line)];
    const i = dirOf(line).stops.findIndex(s => s[0] === code);
    return i < 0 ? null : i;
  };
  const saveLoc = () => store.set("loc", state.loc);
  let obStep = 0; // first-time guide step (0 = not running)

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
  const myPoint = () => (state.onWay || state.loc.how === "gps") ? state.gpsPos : state.loc.how === "point" ? state.loc.point : null;
  const walkSec = (from, stop) => dist(from, stopLL(stop)) * 1.3 / WALK_MS + 30;
  const accessSec = stop => { const p = myPoint(); return p ? walkSec(p, stop) : state.loc.minutes * 60; };
  const driveSec = (from, stop) => dist(from, stopLL(stop)) * 1.35 / CAR_MS + PARK;

  function prepareDir(dir) {
    const c = dir.shape, cum = [0];
    for (let i = 1; i < c.length; i++) cum.push(cum[i - 1] + dist(c[i - 1], c[i]));
    const total = cum[cum.length - 1];
    const k = total / (dir.legs.reduce((s, l) => s + l, 0) || 1);
    const stopD = [0];
    dir.legs.forEach(l => stopD.push(stopD[stopD.length - 1] + l * k));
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
    const shabbat = shabbatNow(t);
    const deps = live ? [...new Set([...dir.departures, ...live.trips.keys()])].sort((a, b) => a - b) : dir.departures;
    // On Shabbat the weekday timetable doesn't apply: keep only buses that really report GPS.
    const runs = deps.flatMap(dep => (live && live.trips.get(dep) || [null]).map(g => ({ dep, g }))).filter(r => !shabbat || r.g);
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

  function findCatch(dir, trip, mi, t) {
    const from = myPoint() || stopLL(dir.stops[mi]);
    for (let j = Math.max(mi + 1, trip.nextIdx); j < dir.stops.length; j++) {
      const drive = driveSec(from, dir.stops[j]), margin = etaAt(dir, trip, j, t) - drive;
      if (margin >= 60) return { catchIdx: j, margin, drive };
    }
    return null;
  }

  // The one question parents have: what do I do right now?
  function decide(line, t) {
    const dir = dirOf(line), trips = tripsFor(dir, t), mi = mineIdx(line);
    const firstActive = trips.find(isActive) || trips.find(x => x.phase === "waiting") || trips[trips.length - 1];
    if (state.mode === "map" || mi == null) return { tone: mi == null ? "pick" : "map", trips, trip: firstActive };
    if (shabbatNow(t) && !trips.some(x => x.phase !== "done")) return { tone: "shabbat", chip: "שבת שלום", trips, trip: null, access: accessSec(dir.stops[mi]) };
    const access = accessSec(dir.stops[mi]);
    const future = trips.filter(x => etaAt(dir, x, mi, t) > -20);
    const rate = (trip, extra) => {
      const eta = etaAt(dir, trip, mi, t), leave = eta - access - BUFFER;
      if (eta <= 20) return Object.assign({ tone: "go", chip: "האוטובוס בתחנה שלך", trip, eta: 0, access }, extra);
      if (leave > 180) return Object.assign({ tone: "ok", chip: "יש זמן", trip, eta, leave, access }, extra);
      if (leave > 0) return Object.assign({ tone: "prep", chip: "מתכוננים לצאת", trip, eta, leave, access }, extra);
      if (eta > access) return Object.assign({ tone: "go", chip: "צאו עכשיו", trip, eta, access }, extra);
      return null;
    };
    const t1 = future[0];
    if (t1) {
      const r1 = rate(t1);
      if (r1) return Object.assign(r1, { trips });
      const c = findCatch(dir, t1, mi, t);
      if (c) return Object.assign({ tone: "catch", chip: "לא תספיקו ברגל — יש פתרון", trip: t1, trips, access }, c);
      const t2 = future[1];
      const r2 = t2 && rate(t2, { missedPrev: true });
      if (r2) return Object.assign(r2, { trips });
    }
    const passed = [...trips].reverse().find(x => isActive(x) && etaAt(dir, x, mi, t) <= -20);
    const c = passed && findCatch(dir, passed, mi, t);
    if (c) return Object.assign({ tone: "catch", chip: "פספסתם — יש פתרון", trip: passed, trips, access }, c);
    return { tone: "gone", chip: "אין עוד נסיעות היום", trips, trip: trips[trips.length - 1], next: dir.departures[0], access };
  }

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
  async function pollRelay(dirs) {
    const stops = [...new Set(dirs.flatMap(probeStops))];
    const chunks = [];
    for (let i = 0; i < stops.length; i += 8) chunks.push(stops.slice(i, i + 8));
    const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 20000);
    try {
      const answers = await Promise.all(chunks.map(async c => {
        const sent = Date.now();
        const res = await fetch(`${RELAY}?stops=${c.join(",")}`, { cache: "no-store", signal: ctrl.signal });
        if (!res.ok) throw new Error(res.status);
        const body = await res.json(), got = Date.now();
        if (body.at) clockSkew = (sent + got) / 2 - Date.parse(body.at);
        return body;
      }));
      const visits = answers.flatMap(a => a.visits || []);
      const partial = answers.some(a => a.errors && a.errors.length);
      relayOkAt = Date.now();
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
        // Some stops failed and this line got nothing: keep what we had (if recent) instead of wiping live buses.
        const prev = state.gps.get(dir.line_ref);
        if (!trips.size && partial && prev && prev.src === "live" && Date.now() - prev.at < 120e3) continue;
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
  let relayOkAt = 0;
  async function pollAll() {
    const dirs = state.lines.map(id => dirOf(lineById(id)));
    if (RELAY) {
      try { return await pollRelay(dirs); } catch (e) {
        // A short hiccup: keep showing the live buses we have. Only a longer outage falls back to the archive,
        // which runs ~10 minutes behind (that is where "picked up 9 minutes ago" came from).
        if (Date.now() - relayOkAt < 120e3) return;
      }
    }
    await Promise.all(dirs.map(pollOne));
  }
  const pollGps = () => DEMO ? Promise.resolve() : polling || (polling = pollAll().finally(() => { polling = null; }));

  // ---------- Device location (only when the user asks for it) ----------
  let watchId = null;
  function syncGeoWatch() {
    const want = state.mode === "plan" && (state.loc.how === "gps" || !!state.onWay);
    if (want && watchId == null && navigator.geolocation) {
      watchId = navigator.geolocation.watchPosition(
        p => { state.gpsPos = [p.coords.latitude, p.coords.longitude]; drawMe(); },
        () => {
          if (state.onWay && !state.gpsPos) { setOnWay(false); toast("כדי לעקוב אחרי ההליכה צריך לאשר מיקום בדפדפן"); return; }
          toast("לא הצלחנו לזהות מיקום — אפשר לבחור על המפה");
        },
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

  const root = document.documentElement;
  const DENSITY = { big: 1.18, normal: 1, compact: .87, mini: .75 };
  const uiScale = () => {
    const p = store.get("pref.density", "auto");
    return p === "auto" ? (Math.min(innerWidth, innerHeight) < 500 ? DENSITY.compact : 1) : DENSITY[p] || 1;
  };
  function applyDensity() {
    root.style.setProperty("--ui", uiScale());
    root.classList.toggle("big-text", store.get("pref.density", "auto") === "big"); // large letters + stronger contrast
    updateZoomClasses();
  }

  // ---------- Night mode: dark colours and a dark map after sunset (or always / never, by choice) ----------
  const STYLE_DAY = "https://tiles.openfreemap.org/styles/positron", STYLE_NIGHT = "https://tiles.openfreemap.org/styles/dark";
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  let mapStyle = STYLE_DAY;
  function isNight() {
    const p = store.get("pref.theme", "auto");
    if (p !== "auto") return p === "dark";
    const t = DEMO ? state.simT : nowIL(), [rise, set] = sunNow();
    return t > (set + 0.4) * 3600 || t < rise * 3600;
  }
  function applyTheme() {
    const night = isNight();
    root.classList.toggle("night", night);
    if (metaTheme) metaTheme.content = night ? "#0b1120" : "#0f172a";
    const want = night ? STYLE_NIGHT : STYLE_DAY;
    if (want !== mapStyle) { mapStyle = want; try { glMap.setStyle(want); } catch (e) {} }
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
    const ordered = state.lines.filter(id => id !== state.primary).concat(state.primary);
    for (const id of ordered) {
      const line = lineById(id), dir = dirOf(line), color = line.color, primary = id === state.primary;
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
          .on("click", () => { setPrimary(line.id); })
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
    if (state.mode !== "plan") return;
    const p = myPoint();
    if (!p) return;
    const home = state.loc.how === "point" && !state.onWay;
    L.marker(p, {
      interactive: false, keyboard: false, zIndexOffset: 900,
      icon: L.divIcon({ className: "", iconSize: [40, 40], html: home ? `<div class="me-home">${HOME_SVG}</div>` : `<div class="me-dot"></div>` })
    }).addTo(meLayer);
  }

  function paintSigns(line, d, t) {
    const r = routes.get(line.id);
    if (!r || !r.primary) return;
    const dir = dirOf(line), mi = state.mode === "plan" ? mineIdx(line) : null, ci = d.catchIdx;
    const trip = d.trip;
    const nextAny = j => { let best = Infinity; for (const x of d.trips) { const e = etaAt(dir, x, j, t); if (e > -20 && e < best) best = e; } return best; };
    r.signs.forEach((m, i) => {
      const el = m.getElement();
      if (!el) return;
      const planView = state.mode === "plan" && trip;
      const gone = planView && trip.phase !== "waiting" && i <= trip.lastIdx && i !== trip.atIdx;
      const here = planView ? trip.atIdx === i : d.trips.some(x => isActive(x) && x.atIdx === i);
      const eta = planView ? etaAt(dir, trip, i, t) : nextAny(i);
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
    const vh = window.innerHeight;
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
  function fitVisible(focus) {
    const b = L.latLngBounds([]);
    const line = primaryLine(), dir = dirOf(line), d = decisions.get(line.id);
    const mi = state.mode === "plan" ? mineIdx(line) : null;
    if (focus && mi != null && d) {
      b.extend(stopLL(dir.stops[mi]));
      if (d.trip && d.trip.phase !== "done") b.extend(pointAt(dir, d.trip.d).ll);
      if (d.catchIdx != null) b.extend(stopLL(dir.stops[d.catchIdx]));
      const p = myPoint();
      if (p && dist(p, stopLL(dir.stops[mi])) < 5000) b.extend(p);
    }
    if (!b.isValid() || b.getNorthEast().equals(b.getSouthWest())) state.lines.forEach(id => dirOf(lineById(id)).shape.forEach(c => b.extend(c)));
    const p = mapPadding();
    map.fitBounds(b, { paddingTopLeft: p.tl, paddingBottomRight: p.br, maxZoom: 16 });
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
      if (Math.abs(moved) < 6) snap = (snap + 1) % 4;
      else {
        const h = startH + moved, hs = snapHeights();
        snap = hs.reduce((best, v, i) => Math.abs(v - h) < Math.abs(hs[best] - h) ? i : best, 0);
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
      if (next === snap && Math.abs(moved) > 50) next = Math.max(0, Math.min(3, snap + (moved > 0 ? 1 : -1)));
      snap = next; tY = null; tDrag = false;
      applySheet();
    };
    body.addEventListener("touchend", tEnd);
    body.addEventListener("touchcancel", tEnd);
  })();

  // ---------- Sheet content ----------
  let rows = [], chips = [], passedToggle = null, tabsEl = null;

  function buildSheet() {
    const line = primaryLine(), dir = dirOf(line);
    heroBox.innerHTML = "";
    body.innerHTML = "";
    rows = []; chips = []; passedToggle = null; tabsEl = null;
    root.style.setProperty("--line-c", line.color);

    const ctx = document.createElement("div");
    ctx.className = "ctx";
    ctx.innerHTML = `<div class="dir-seg">${["to", "back"].map(k => `<button data-dir="${k}" class="${k === state.dir ? "is-on" : ""}">${k === "to" ? "יציאה מהקריה" : "חזרה לקריה"}</button>`).join("")}</div>
      ${state.mode === "plan" && mineIdx(line) != null && !state.picking ? `<button class="link-btn" data-change>החלפת תחנה</button>` : ""}`;
    ctx.querySelectorAll("[data-dir]").forEach(b => b.addEventListener("click", () => setDir(b.dataset.dir)));
    const ch = ctx.querySelector("[data-change]");
    if (ch) ch.addEventListener("click", () => { state.picking = true; buildSheet(); if (!isSide()) { snap = 3; applySheet(); } });
    if (state.mode === "plan") heroBox.appendChild(buildPlaces());
    heroBox.appendChild(ctx);

    if (state.lines.length > 1) {
      tabsEl = document.createElement("div");
      tabsEl.className = "line-tabs";
      tabsEl.innerHTML = state.lines.map(id => `<button data-line="${id}" class="${id === state.primary ? "is-on" : ""}" style="--c:${lineById(id).color}"><b>${id}</b><span></span></button>`).join("");
      tabsEl.querySelectorAll("button").forEach(b => b.addEventListener("click", () => setPrimary(b.dataset.line)));
      heroBox.appendChild(tabsEl);
    }

    if (state.mode === "plan" && (state.picking || mineIdx(line) == null)) { buildPicker(line, dir); requestAnimationFrame(() => applySheet()); return; }

    const card = document.createElement("div");
    card.style.setProperty("--c", line.color);
    if (state.mode === "plan") {
      card.className = "hero";
      card.innerHTML = `
        <div class="hero-top">
          <span class="chip"><i></i><span class="chip-text"></span></span>
          <span class="hero-line">${BUS_SVG}${line.id}</span>
        </div>
        <div class="hero-main">
          <div class="ring-wrap">
            <svg class="ring" viewBox="0 0 120 120" aria-hidden="true"><circle class="ring-bg" cx="60" cy="60" r="53"/><circle class="ring-fg" cx="60" cy="60" r="53" pathLength="100"/></svg>
            <div class="hero-big"><b></b><span></span></div>
          </div>
          <div class="hero-txt"><div class="hero-kicker"></div><div class="hero-sub"></div><div class="hero-away"></div></div>
        </div>
        <div class="hero-dots"><div class="hd-line"><i></i></div><div class="hd-stops"></div><span class="hd-bus">${BUS_SVG}</span></div>
        <div class="hero-hint" hidden></div>
        <div class="live-note"><span class="src-badge"></span><span class="live-text"></span></div>
        <button class="onway-btn" data-onway></button>
        <div class="loc-row"></div>
        <div class="bell-row"><button class="bell-btn" data-bell></button></div>
        <div class="hero-actions">
          <a class="btn btn-primary" target="_blank" rel="noopener noreferrer" data-waze></a>
          <button class="btn" data-show>הצג במפה</button>
        </div>`;
      card.querySelector("[data-onway]").addEventListener("click", () => setOnWay(!state.onWay));
      card.querySelector("[data-show]").addEventListener("click", () => {
        const d = decisions.get(line.id);
        focusStop(d && d.catchIdx != null ? d.catchIdx : mineIdx(line), false);
      });
      card.querySelector("[data-bell]").addEventListener("click", toggleAlerts);
      card.querySelector(".loc-row").addEventListener("click", e => {
        const b = e.target.closest("[data-acc]");
        if (b) {
          state.loc.minutes = Math.max(1, Math.min(20, state.loc.minutes + +b.dataset.acc));
          saveLoc(); renderSlow(); return;
        }
        if (e.target.closest("[data-loc]")) openSettings("loc");
      });
    } else {
      card.className = "map-card";
      card.innerHTML = `<div class="mc-top"><span class="hero-line">${BUS_SVG}${line.id}</span><b>${dir.from.split("-")[0]} ← ${dir.to.split("-")[0]}</b></div>
        <div class="mc-stats"></div>`;
    }
    heroBox.appendChild(card);
    if (state.mode === "plan") {
      renderBell();
      const board = document.createElement("div");
      board.className = "board"; board.id = "board";
      body.appendChild(board);
      renderBoard();
      pollBoard();
    }

    const head = document.createElement("div");
    head.className = "tl-head";
    head.innerHTML = `<span style="color:${line.color}">קו ${line.id}</span><small>${dir.stops.length} תחנות${state.mode === "map" ? " · האוטובוס הבא לכל תחנה" : ""}</small>`;
    const legend = document.createElement("div");
    legend.className = "legend";
    legend.innerHTML = `<span><i class="lg-live"></i>LIVE · GPS מ-4 הדקות האחרונות</span><span><i class="lg-stale"></i>GPS ישן (עד 12 דק׳)</span><span><i class="lg-est"></i>לפי לוח הזמנים בלבד</span>`;
    const wrap = document.createElement("div");
    wrap.className = "tl-wrap";
    wrap.style.setProperty("--c", line.color);
    const ul = document.createElement("ul");
    ul.className = "tl" + (state.mode === "map" ? " tl-map" : "");
    passedToggle = document.createElement("li");
    passedToggle.className = "tl-toggle";
    passedToggle.addEventListener("click", () => { state.showPassed = !state.showPassed; renderSlow(); });
    ul.appendChild(passedToggle);
    rows = dir.stops.map((s, i) => {
      const li = document.createElement("li");
      li.className = "tl-row";
      li.innerHTML = `<span class="tl-dot"></span>
        <div><div class="tl-name">${s[1]}</div><div class="tl-sub">${s[5]} · תחנה ${s[0]}</div></div>
        <div class="tl-eta"></div>
        ${state.mode === "plan" ? `<button class="tl-star" aria-label="קבע כתחנה שלי">★</button>` : ""}`;
      li.addEventListener("click", () => focusStop(i, false));
      const star = li.querySelector(".tl-star");
      if (star) star.addEventListener("click", e => { e.stopPropagation(); setMine(line, i); });
      ul.appendChild(li);
      return li;
    });
    wrap.append(ul);
    const note = document.createElement("p");
    note.className = "data-note";
    note.textContent = `לוח זמנים: משרד התחבורה (${DATA.date.split("-").reverse().join(".")}). מיקומים בזמן אמת: משרד התחבורה דרך curlbus.`;
    body.append(head, legend, wrap, note);
    requestAnimationFrame(() => applySheet());
  }

  function buildPicker(line, dir) {
    const box = document.createElement("div");
    box.className = "picker";
    box.style.setProperty("--c", line.color);
    box.innerHTML = `${obStep === 2 ? `<div class="ob-step">שלב 2 מתוך 3</div>` : ""}
      <div class="pk-title">באיזו תחנה עולים?</div>
      <div class="pk-sub">קו ${line.id} · ${dir.from.split("-")[0]} ← ${dir.to.split("-")[0]}</div>
      <button class="btn btn-primary pk-near">${PIN_SVG}התחנה הכי קרובה אליי</button>
      <input class="pk-search" type="search" placeholder="חיפוש לפי שם תחנה או רחוב" aria-label="חיפוש תחנה">
      <p class="pk-hint">אפשר גם ללחוץ על תחנה במפה · <button class="link-btn pk-maponly">רק להסתכל על המפה</button></p>
      ${mineIdx(line) != null ? `<button class="link-btn pk-cancel">ביטול</button>` : ""}`;
    heroBox.appendChild(box);
    const list = document.createElement("ul");
    list.className = "pk-list";
    body.appendChild(list);
    let from = myPoint();
    const draw = () => {
      const q = box.querySelector(".pk-search").value.trim();
      let items = dir.stops.map((s, i) => ({ s, i, km: from ? dist(from, stopLL(s)) / 1000 : null }))
        .filter(x => !q || x.s[1].includes(q) || String(x.s[0]).includes(q));
      if (from) items.sort((a, b) => a.km - b.km);
      list.innerHTML = items.map(x => `<li data-i="${x.i}"><span class="pk-dot"></span><span class="pk-tx"><b>${x.s[1]}</b><small>${x.s[5]} · תחנה ${x.s[0]}</small></span>${x.km != null ? `<span class="pk-km">${x.km < 1 ? Math.round(x.km * 1000) + " מ׳" : x.km.toFixed(1) + " ק״מ"}</span>` : ""}</li>`).join("")
        || `<li class="pk-empty">לא נמצאה תחנה</li>`;
    };
    list.addEventListener("click", e => { const li = e.target.closest("li[data-i]"); if (li) setMine(line, +li.dataset.i); });
    box.querySelector(".pk-search").addEventListener("input", draw);
    box.querySelector(".pk-maponly").addEventListener("click", () => setMode("map"));
    const cancel = box.querySelector(".pk-cancel");
    if (cancel) cancel.addEventListener("click", () => { state.picking = false; buildSheet(); renderSlow(); });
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
    if (state.mode === "plan" && (state.picking || mineIdx(line) == null)) setMine(line, i);
    else focusStop(i, true);
  }
  function setMine(line, i) {
    state.mine[ctxKey(line)] = dirOf(line).stops[i][0];
    store.set("mine", state.mine);
    state.picking = false;
    state.lastTone = null;
    resetSignKinds();
    buildSheet();
    renderSlow();
    if (!isSide()) { snap = 1; applySheet(); }
    requestAnimationFrame(() => fitVisible(true));
    if (obStep === 2) showOnboard(3);
  }
  const resetSignKinds = () => routes.forEach(r => r.signs.forEach(m => { const el = m.getElement && m.getElement(); if (el) el.dataset.kind = "x"; }));

  function toggleLine(id) {
    const adding = !state.lines.includes(id);
    let lines = adding ? state.lines.concat(id) : state.lines.filter(x => x !== id);
    if (!lines.length) { toast("צריך להשאיר לפחות קו אחד"); return; }
    lines = DATA.lines.map(l => l.id).filter(x => lines.includes(x));
    state.lines = lines;
    state.primary = adding ? id : (lines.includes(state.primary) ? state.primary : lines[0]);
    store.set("lines", lines);
    store.set("primary", state.primary);
    switchContext();
  }
  function setPrimary(id) {
    if (!state.lines.includes(id)) return;
    state.primary = id;
    store.set("primary", id);
    switchContext();
  }
  function setDir(dir) {
    if (dir !== state.dir) learnDir(dir);
    state.dir = dir;
    store.set("dir", dir);
    switchContext();
  }
  function setMode(mode) {
    state.mode = mode;
    store.set("mode", mode);
    syncGeoWatch();
    switchContext();
  }
  function switchContext() {
    state.lastTone = null; state.picking = false;
    renderLinesUi();
    buildRoutes();
    buildSheet();
    drawMe();
    renderSlow();
    pollGps().then(renderSlow);
    requestAnimationFrame(() => fitVisible(true));
  }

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

  // ---------- Live stop board: every line at my stop, with the Ministry's real-time ETA ----------
  const boardState = { code: null, rows: null, err: false, busy: false };
  async function pollBoard() {
    if (DEMO || !RELAY || state.mode !== "plan" || boardState.busy) return;
    const line = primaryLine(), mi = mineIdx(line);
    if (mi == null) return;
    const code = dirOf(line).stops[mi][0];
    boardState.busy = true;
    try {
      const res = await fetch(`${RELAY}?stops=${code}`, { cache: "no-store" });
      if (!res.ok) throw new Error(res.status);
      const j = await res.json();
      Object.assign(boardState, { code, updated: Date.now(), rows: j.visits || [], err: false });
    } catch (e) {
      boardState.err = true;
      if (boardState.code !== code) setTimeout(pollBoard, 3000); // nothing shown yet: retry soon
    }
    boardState.busy = false;
    renderBoard();
  }
  function boardEta(eta) { return eta < 60 ? "מגיע" : mins(eta) + " דק׳"; }
  function boardArrivals(stop, now) {
    if (boardState.code !== stop[0] || !boardState.rows ||
        now - boardState.updated > 60000) return [];
    const seen = new Set(), list = [];
    for (const v of boardState.rows) {
      const eta = (parseTs(v.eta).getTime() + clockSkew - now) / 1000;
      if (!Number.isFinite(eta) || eta < -30 || seen.has(v.trip) || v.dest === stop[1]) continue; // gone, duplicate, or ends here
      seen.add(v.trip);
      const fresh = v.lat != null && now - (parseTs(v.fix).getTime() + clockSkew) < GPS_FRESH * 1000;
      list.push({ v, eta, fresh });
    }
    list.sort((a, b) => a.eta - b.eta);
    return list;
  }
  function renderBoard(now = Date.now()) {
    const el = document.getElementById("board");
    if (!el) return;
    const line = primaryLine(), mi = mineIdx(line);
    if (mi == null) { el.hidden = true; return; }
    const stop = dirOf(line).stops[mi];
    let html = `<div class="bd-head"><b>השלט בתחנה · ${stop[1]}</b><small>כל הקווים · זמן אמת</small></div>`;
    if (DEMO || !RELAY) { el.hidden = true; return; }
    el.hidden = false;
    if (boardState.code !== stop[0] || !boardState.rows || now - boardState.updated > 60000) html += `<p class="bd-empty">${boardState.err ? "אין חיבור לשרת כרגע" : "טוען…"}</p>`;
    else {
      const list = boardArrivals(stop, now);
      html += list.length ? `<ul class="bd-list">${list.slice(0, 7).map(({ v, eta, fresh }) => {
        const l = lineById(v.line_name);
        return `<li class="${String(v.line) === String(dirOf(line).line_ref) ? "bd-mine" : ""}"><b class="bd-line" style="--c:${l ? l.color : "#64748b"}">${v.line_name}</b>
          <span class="bd-dest">${v.dest ? "אל " + v.dest : ""}</span>
          <span class="bd-eta">${boardEta(eta)}<i class="${fresh ? "" : "off"}" title="${fresh ? "LIVE" : "לפי לוח זמנים"}"></i></span></li>`;
      }).join("")}</ul>` : `<p class="bd-empty">אין אוטובוסים בחצי השעה הקרובה</p>`;
    }
    if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
  }

  // ---------- "Time to leave" alerts (work while the app is open, also in the background) ----------
  const alertsOn = () => store.get("alerts", false);
  function renderBell() {
    const b = heroBox.querySelector("[data-bell]");
    if (!b) return;
    b.classList.toggle("is-on", alertsOn());
    b.textContent = alertsOn() ? "🔔 התראה לפני יציאה: פועלת" : "🔕 התראה כשצריך לצאת";
  }
  async function toggleAlerts() {
    if (alertsOn()) { store.set("alerts", false); toast("ההתראות כבויות"); renderBell(); return; }
    if ("Notification" in window && Notification.permission === "default") { try { await Notification.requestPermission(); } catch (e) {} }
    store.set("alerts", true);
    alertSeeded = false;
    const ok = "Notification" in window && Notification.permission === "granted";
    toast(ok ? "תקבלו התראה כשנשארו כ-2 דקות לצאת, ושוב ברגע שצריך לצאת. עובד כל עוד האפליקציה פתוחה (גם ברקע)."
      : "ההתראות חסומות בדפדפן — נרטוט ונציג הודעה כשהאפליקציה פתוחה");
    renderBell();
  }
  function notify(title, text, onScreenToo) {
    try { if (navigator.vibrate) navigator.vibrate([300, 150, 300]); } catch (e) {}
    if (!document.hidden || !("Notification" in window) || Notification.permission !== "granted") { if (onScreenToo || document.hidden) toast(`${title} · ${text}`, "go"); return; }
    const opts = { body: text, icon: "icon-192.png", tag: "leave", renotify: true, vibrate: [300, 150, 300] };
    const fallback = () => { try { new Notification(title, opts); } catch (e) {} };
    if (navigator.serviceWorker) navigator.serviceWorker.getRegistration().then(r => r ? r.showNotification(title, opts) : fallback()).catch(fallback);
    else fallback();
  }
  const alerted = new Set();
  let alertSeeded = false;
  function checkAlerts() {
    if (!alertsOn() || state.mode !== "plan" || DEMO && !params.has("alerts")) return;
    const line = primaryLine(), mi = mineIdx(line);
    if (mi == null) return;
    const d = decide(line, T()), s = dirOf(line).stops[mi];
    if (!d.trip) return;
    const k = `${line.id}|${state.dir}|${d.trip.key}`;
    const due = [];
    // On screen, "go" already shows its own toast, so only vibrate for it.
    if (d.tone === "prep" && d.leave <= 150) due.push([k + "|soon", `עוד ${mins(d.leave)} דק׳ יוצאים`, `קו ${line.id} יגיע ל${s[1]} ב-${fmtClock(T() + d.eta)}`, true]);
    if (d.tone === "go" && d.eta > 0) due.push([k + "|go", "צאו עכשיו!", `קו ${line.id} מגיע ל${s[1]} בעוד ${mins(d.eta)} דק׳`, false]);
    for (const [key, title, text, onScreen] of due) {
      if (alerted.has(key)) continue;
      alerted.add(key);
      if (alertSeeded) notify(title, text, onScreen); // nothing on the first check: the user is already looking
    }
    alertSeeded = true;
  }

  // ---------- Smart direction: open in the direction you usually ride at this hour ----------
  function learnDir(dir) {
    const u = store.get("dirUse", {}), h = String(new Date().getHours());
    u[h] = u[h] || { to: 0, back: 0 };
    u[h][dir] = (u[h][dir] || 0) + 1;
    store.set("dirUse", u);
  }
  function usualDir() {
    const u = store.get("dirUse", {}), h = new Date().getHours();
    let to = 0, back = 0;
    for (const dh of [-1, 0, 1]) {
      const c = u[(h + dh + 24) % 24];
      if (c) { to += (c.to || 0) * (dh ? 1 : 2); back += (c.back || 0) * (dh ? 1 : 2); }
    }
    if (to + back < 3 || to === back) return null;
    return to > back ? "to" : "back";
  }
  function applyUsualDir() {
    const want = usualDir();
    if (!want || want === state.dir) return false;
    state.dir = want;
    store.set("dir", want);
    setTimeout(() => toast(`פתחתי ב"${want === "to" ? "יציאה מהקריה" : "חזרה לקריה"}" — כמו שאתם נוסעים בדרך כלל בשעה הזו`), 1200);
    return true;
  }

  // ---------- Saved places: "הביתה" / "לעבודה" = a line, a direction and a stop, one tap away ----------
  const PLACES = [["home", "🏠", "הביתה"], ["work", "💼", "לעבודה"]];
  const placeNow = () => { const line = primaryLine(), code = state.mine[ctxKey(line)]; return code ? { line: line.id, dir: state.dir, stop: code } : null; };
  const samePlace = (a, b) => !!(a && b && a.line === b.line && a.dir === b.dir && a.stop === b.stop);
  function buildPlaces() {
    const places = store.get("places", {}), cur = placeNow();
    const box = document.createElement("div");
    box.className = "places";
    box.innerHTML = PLACES.map(([k, ic, name]) => {
      const p = places[k], line = p && lineById(p.line);
      return line
        ? `<button data-place="${k}" class="${samePlace(p, cur) ? "is-on" : ""}" style="--c:${line.color}"><span class="pl-ic">${ic}</span><b>${name}</b><em>${line.id}</em></button>`
        : `<button data-place="${k}" class="is-empty"><span class="pl-ic">${ic}</span><b>${name}</b><em>+ שמירה</em></button>`;
    }).join("");
    box.querySelectorAll("[data-place]").forEach(b => {
      let timer = null, held = false;
      b.addEventListener("pointerdown", () => { held = false; timer = setTimeout(() => { held = true; savePlace(b.dataset.place); }, 650); });
      const cancel = () => clearTimeout(timer);
      ["pointerup", "pointerleave", "pointercancel"].forEach(ev => b.addEventListener(ev, cancel));
      b.addEventListener("contextmenu", e => e.preventDefault());
      b.addEventListener("click", () => {
        if (held) return;
        if (store.get("places", {})[b.dataset.place]) goPlace(b.dataset.place); else savePlace(b.dataset.place);
      });
    });
    return box;
  }
  function savePlace(k) {
    const cur = placeNow(), name = PLACES.find(p => p[0] === k)[2];
    if (!cur) { toast("קודם בוחרים תחנה, ואז שומרים"); return; }
    const places = store.get("places", {});
    places[k] = cur;
    store.set("places", places);
    try { navigator.vibrate && navigator.vibrate(30); } catch (e) {}
    toast(`נשמר: "${name}" = קו ${cur.line} מ${dirOf(primaryLine()).stops[mineIdx(primaryLine())][1]} · לשינוי: לחיצה ארוכה`);
    buildSheet(); renderSlow();
  }
  function goPlace(k) {
    const p = store.get("places", {})[k], line = p && lineById(p.line);
    if (!line || !line.dirs[p.dir]) return;
    if (!state.lines.includes(p.line)) {
      state.lines = DATA.lines.map(l => l.id).filter(x => x === p.line || state.lines.includes(x));
      store.set("lines", state.lines);
    }
    state.primary = p.line; store.set("primary", p.line);
    if (state.dir !== p.dir) learnDir(p.dir);
    state.dir = p.dir; store.set("dir", p.dir);
    state.mine[`${p.line}|${p.dir}`] = p.stop; store.set("mine", state.mine);
    switchContext();
  }

  // ---------- Rendering ----------
  const srcText = (trip, t) => {
    if (DEMO) return { live: false, txt: "מצב הדגמה · לפי לוח הזמנים" };
    // Waiting at the first stop: buses there report rarely, so an old fix there is normal, not a broken feed.
    if (trip && trip.gps && trip.phase === "waiting") return { cls: "", badge: "בתחנת המוצא", txt: `עוד לא יצא לדרך · יוצא ב-${fmtClock(trip.dep + trip.delay)}` };
    if (trip && trip.gps) {
      const dl = trip.delay, late = dl > 90 ? `מאחר ${mins(dl)} דק׳` : dl < -90 ? `מקדים ${mins(-dl)} דק׳` : "בזמן";
      return trip.fresh
        ? { cls: "live", badge: "LIVE", txt: `האוטובוס נקלט ב-GPS לפני ${ago(trip.age)} · ${trip.stillFor != null && trip.stillFor >= 10 ? `עומד כבר ${fmtDur(trip.stillFor)}` : late}` }
        : { cls: "stale", badge: "GPS ישן", txt: `המיקום האחרון התקבל לפני ${ago(trip.age)} · ${late} · ייתכן שכבר לא מדויק` };
    }
    if (trip && trip.unseen) return { cls: "none", badge: "לא מאותר", txt: "האוטובוס הזה לא משדר GPS — ייתכן שלא יצא. הזמן לפי לוח הזמנים בלבד" };
    return { cls: "", badge: "לפי לו״ז", txt: trip && trip.phase === "waiting" ? "עוד לא יצא · הזמן לפי לוח הזמנים" : "אין GPS · הזמן לפי לוח הזמנים בלבד" };
  };

  function vehCallout(line, dir, trip, t) {
    const mi = state.mode === "plan" ? mineIdx(line) : null;
    if (trip.phase === "waiting") return `יוצא ב-${fmtClock(trip.dep + trip.delay)}`;
    if (trip.phase === "done") return "סיים מסלול";
    if (trip.stillFor != null && trip.stillFor >= 10) {
      const where = trip.atIdx != null ? (mi === trip.atIdx ? "בתחנה שלך" : `בתחנה ${dir.stops[trip.atIdx][1]}`) : "בדרך (רמזור/פקק)";
      return `עומד ${where} כבר ${fmtDur(trip.stillFor)}`;
    }
    if (mi != null && trip.atIdx === mi) return "בתחנה שלך";
    if (mi != null && trip.lastIdx < mi) return `${mins(etaAt(dir, trip, mi, t))} דק׳ אליך`;
    return trip.atIdx != null ? "עוצר בתחנה" : `הבאה: ${dir.stops[Math.min(trip.nextIdx, dir.stops.length - 1)][1]}`;
  }

  function renderSlow() {
    const t = T();
    decisions = new Map(state.lines.map(id => [id, decide(lineById(id), t)]));
    for (const id of state.lines) {
      const line = lineById(id), dir = dirOf(line), d = decisions.get(id), r = routes.get(id), trip = d.trip;
      if (!r || !trip) continue;
      const showProgress = state.mode === "plan" && r.primary;
      const p = pointAt(dir, trip.phase === "waiting" || !showProgress ? 0 : trip.d);
      r.passedLine.setLatLngs(showProgress && trip.phase !== "waiting" ? dir.shape.slice(0, p.seg + 1).concat([p.ll]) : []);
      r.aheadLine.setLatLngs(showProgress ? [p.ll].concat(dir.shape.slice(p.seg + 1)) : dir.shape);
      r.arrows.forEach(a => a.m.setOpacity(!showProgress || a.d > trip.d ? 1 : 0));
      r.trail.forEach((tl, k) => tl.setLatLngs(trip.phase === "moving" ? sliceRoute(dir, trip.d - 60 * (4 - k), trip.d - 60 * (3 - k)) : []));
      r.gpsLink.setLatLngs([]);
      if (r.nextRing) {
        if (showProgress && trip.nextIdx < dir.stops.length && trip.phase !== "done") r.nextRing.setLatLng(stopLL(dir.stops[trip.nextIdx])).setOpacity(1);
        else r.nextRing.setOpacity(0);
      }
      paintSigns(line, d, t);
    }
    document.getElementById("clockTime").textContent = fmtClock(t);
    const now = Date.now();
    renderTabs(t, now);
    renderBoard(now);

    const line = primaryLine(), dir = dirOf(line), d = decisions.get(line.id);
    if (!rows.length) return;
    if (state.mode === "plan") renderPlanList(line, dir, d, t);
    else renderMapList(line, dir, d, t);

    if (state.mode === "plan" && state.lastTone && state.lastTone !== d.tone) {
      const s = dir.stops[mineIdx(line)];
      if (d.tone === "go" && d.eta > 0) toast(`זמן לצאת! קו ${line.id} מגיע ל${s[1]} בעוד ${mins(d.eta)} דק׳`, "go");
      if (d.tone === "catch") toast(`סעו ל${dir.stops[d.catchIdx][1]} — תגיעו ${mins(d.margin)} דק׳ לפני קו ${line.id}`, "catch");
    }
    state.lastTone = d.tone;
  }

  function renderTabs(t, now) {
    if (!tabsEl) return;
    tabsEl.querySelectorAll("button").forEach(b => {
      const line = lineById(b.dataset.line), dir = dirOf(line), d = decisions.get(line.id), mi = mineIdx(line);
      let txt = "";
      if (state.mode === "plan" && mi != null) {
        const arrivals = boardArrivals(dir.stops[mi], now);
        const next = arrivals.find(({ v }) => String(v.line) === String(dir.line_ref));
        if (next) txt = boardEta(next.eta);
        else {
          const etas = d.trips.filter(x => !x.unseen).map(x => etaAt(dir, x, mi, t)).filter(e => e > -20);
          txt = etas.length ? "הערכה: " + fmtEta(Math.min(...etas)) : "אין בדרך";
        }
      } else {
        const n = d.trips.filter(x => isActive(x) && !x.unseen).length;
        txt = n ? `${n} בדרך` : "אין בדרך";
      }
      const sp = b.querySelector("span");
      if (sp.textContent !== txt) sp.textContent = txt;
    });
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

  function renderPlanList(line, dir, d, t) {
    const mi = mineIdx(line), trip = d.trip;
    const isPassed = i => !trip || trip.phase === "done" || (trip.phase !== "waiting" && i <= trip.lastIdx && i !== trip.atIdx);
    const passedCount = rows.filter((_, i) => isPassed(i)).length;
    rows.forEach((row, i) => {
      const passed = isPassed(i);
      row.classList.toggle("passed", passed);
      row.classList.toggle("collapsed", passed && !state.showPassed && i < passedCount - 1 && i !== mi);
      row.classList.toggle("mine", i === mi);
      row.classList.toggle("catch", i === d.catchIdx);
      row.classList.toggle("next", !!trip && i === trip.nextIdx && trip.phase !== "done");
      const eta = trip ? etaAt(dir, trip, i, t) : 0;
      row.querySelector(".tl-eta").innerHTML = passed ? "✓"
        : trip.atIdx === i ? `${trip.fresh ? `<span class="rt"><i></i><i></i></span>` : ""}כאן${trip.stillFor != null && trip.stillFor >= 10 ? `<small>עומד ${fmtDur(trip.stillFor)}</small>` : ""}`
        : `${trip.fresh ? `<span class="rt"><i></i><i></i></span>` : `<span class="est-ic">${CLOCK_SVG}</span>`}${fmtEta(eta)}<small>${
          trip.atIdx == null && i === trip.nextIdx && trip.stillFor != null && trip.stillFor >= 10 ? `עומד בדרך ${fmtDur(trip.stillFor)}` : fmtClock(t + eta)}</small>`;
    });
    passedToggle.hidden = passedCount < 2;
    passedToggle.textContent = state.showPassed ? "הסתר תחנות שעברו" : passedCount === 2 ? "תחנה אחת שעברה" : `${passedCount - 1} תחנות שעברו`;
    railChips(trip ? [trip] : []);
    renderHero(line, dir, d, t);
  }

  function renderMapList(line, dir, d, t) {
    passedToggle.hidden = true;
    rows.forEach((row, i) => {
      let best = null, be = Infinity;
      for (const x of d.trips) { if (x.unseen) continue; const e = etaAt(dir, x, i, t); if (e > -20 && e < be) { be = e; best = x; } }
      row.classList.remove("passed", "collapsed", "mine", "catch");
      row.classList.toggle("next", !!best && be < 90);
      row.querySelector(".tl-eta").innerHTML = !best ? "—"
        : `${best.fresh ? `<span class="rt"><i></i><i></i></span>` : `<span class="est-ic">${CLOCK_SVG}</span>`}${best.atIdx === i ? "כאן" : be > 5940 ? fmtClock(t + be) : fmtEta(be)}<small>${
          best.stillFor != null && best.stillFor >= 10 && (best.atIdx === i || (best.atIdx == null && best.nextIdx === i)) ? `עומד ${best.atIdx === i ? "" : "בדרך "}${fmtDur(best.stillFor)}` : fmtClock(t + be)}</small>`;
    });
    const active = d.trips.filter(x => isActive(x) && !x.unseen);
    railChips(active);
    const stats = heroBox.querySelector(".mc-stats");
    if (stats) {
      const live = active.filter(x => x.fresh).length;
      const nextDep = dir.departures.find(x => x > t);
      const s = active.length
        ? `<span><b>${active.length}</b> אוטובוסים בדרך</span><span class="mc-live"><i class="lg-live"></i>${live} LIVE</span><span><i class="lg-est"></i>${active.length - live} לא בזמן אמת</span>`
        : `<span>אין כרגע אוטובוס בדרך</span>`;
      stats.innerHTML = s + (nextDep != null ? `<span>יציאה הבאה ${fmtClock(nextDep)}</span>` : `<span>אין עוד יציאות היום</span>`);
    }
  }

  function setBig(card, big, unit) {
    const b = card.querySelector(".hero-big b"), u = card.querySelector(".hero-big span"), txt = String(big);
    if (b.textContent !== txt) { b.textContent = txt; b.classList.remove("tick"); void b.offsetWidth; b.classList.add("tick"); }
    if (u.textContent !== unit) u.textContent = unit;
    b.parentElement.dataset.len = Math.min(5, txt.length);
  }
  function setRing(card, frac) {
    const fg = card.querySelector(".ring-fg"), v = (100 - Math.max(0, Math.min(1, frac || 0)) * 100).toFixed(1);
    if (fg.dataset.v !== v) { fg.dataset.v = v; fg.style.strokeDashoffset = v; }
  }
  // A row of the last stops before mine, with the bus moving along it: "3 stops away" at a glance.
  function renderDots(card, dir, trip, mi) {
    const box = card.querySelector(".hero-dots");
    const a = Math.max(0, mi - 8), n = mi - a;
    if (!trip || n < 1) { box.hidden = true; return; }
    box.hidden = false;
    const stopsEl = box.querySelector(".hd-stops"), key = `${a}|${mi}`;
    if (stopsEl.dataset.k !== key) {
      stopsEl.dataset.k = key;
      stopsEl.innerHTML = Array.from({ length: n + 1 }, (_, k) => `<i class="${k === n ? "is-mine" : ""}" title="${dir.stops[a + k][1]}"></i>`).join("");
    }
    let pos;
    if (trip.phase === "waiting") pos = 0;
    else if (trip.atIdx != null) pos = trip.atIdx;
    else {
      const i0 = Math.max(0, trip.lastIdx), i1 = Math.min(trip.nextIdx, dir.stops.length - 1);
      pos = i0 + Math.max(0, Math.min(1, (trip.e - dir.off[i0]) / ((dir.off[i1] - dir.off[i0]) || 1)));
    }
    const f = Math.max(0, Math.min(1, (pos - a) / n));
    box.classList.toggle("far", pos < a);
    box.classList.toggle("est", !trip.fresh);
    box.style.setProperty("--p", f.toFixed(3));
    stopsEl.querySelectorAll("i").forEach((el, k) => el.classList.toggle("done", a + k < pos - 0.01 && a + k !== mi));
  }

  // ---------- "I'm on my way": follow my walk to the stop and say whether I'll make it ----------
  let onWayLevel = null;
  function setOnWay(on) {
    if (on) {
      if (!navigator.geolocation) { toast("הדפדפן לא תומך במיקום"); return; }
      state.onWay = { since: Date.now() }; onWayLevel = null;
      toast("עוקבים אחרי ההליכה שלך לתחנה. בהצלחה!");
    } else state.onWay = null;
    syncGeoWatch();
    renderSlow();
    requestAnimationFrame(() => fitVisible(true));
  }
  function onWayView(line, dir, d, t, mi) {
    const s = dir.stops[mi], me = state.gpsPos;
    if (Date.now() - state.onWay.since > 45 * 60000) { setTimeout(() => setOnWay(false)); return null; }
    if (!me) return { tone: "prep", chip: "בדרך לתחנה", kicker: "מאתרים את המיקום שלך…", big: "…", unit: "", sub: "אם הדפדפן שואל — אשרו מיקום", ring: 0, level: "wait" };
    const future = d.trips.filter(x => etaAt(dir, x, mi, t) > -20), t1 = future[0], t2 = future[1];
    if (!t1) return null;
    const eta = etaAt(dir, t1, mi, t), m = dist(me, stopLL(s)), walk = m < 40 ? 0 : walkSec(me, s), margin = eta - walk;
    const far = m < 1000 ? `${Math.round(m / 10) * 10} מ׳` : `${(m / 1000).toFixed(1)} ק״מ`;
    const at = `תגיע לתחנה ב-${fmtClock(t + walk)} · האוטובוס ב-${fmtClock(t + Math.max(0, eta))} · ${far} ממך`;
    if (m < 40) {
      if (eta <= 20) return { tone: "go", chip: "האוטובוס כאן", kicker: "עלו לאוטובוס", big: "כאן", unit: "", sub: "נסיעה טובה! 🚌", ring: 1, level: "board" };
      return { tone: "ok", chip: "הגעת לתחנה", kicker: "האוטובוס מגיע בעוד", big: mins(eta), unit: "דק׳", sub: `אתה ב<b>${s[1]}</b>. נשאר רק לחכות 🙂`, ring: Math.min(1, eta / 600), level: "there" };
    }
    if (margin >= 90) return { tone: "ok", chip: "תספיק", kicker: "תגיע לפני האוטובוס, ברזרבה של", big: mins(margin), unit: "דק׳", sub: at, ring: Math.min(1, margin / 600), level: "ok" };
    if (margin >= 0) return { tone: "prep", chip: "תזרז קצת", kicker: "זה צמוד! רזרבה של", big: margin < 60 ? Math.round(margin) : mins(margin), unit: margin < 60 ? "שנ׳" : "דק׳", sub: at, ring: margin / 600, level: "hurry" };
    const nxt = t2 ? `האוטובוס הבא מגיע בעוד ${mins(etaAt(dir, t2, mi, t))} דק׳` : "אין עוד אוטובוס היום";
    return { tone: "go", chip: "לא תספיק ברגל", kicker: "האוטובוס יגיע לפניך ב-", big: mins(-margin), unit: "דק׳", sub: `${nxt} · ${at}`, ring: 0, level: "late" };
  }

  // ---------- "Usually late": how this line ran over the last 10 days at this hour (Open Bus archive) ----------
  const hist = new Map(); // line_ref -> { day, byHour: { hour: [extra seconds per ride] } } or "loading"
  function loadHistory(dir) {
    const ref = dir.line_ref, key = "hist." + ref, today = new Date().toISOString().slice(0, 10);
    if (DEMO || hist.has(ref)) return;
    const saved = store.get(key, null);
    if (saved && saved.day === today) { hist.set(ref, saved); return; }
    hist.set(ref, "loading");
    const from = new Date(Date.now() - 10 * 864e5).toISOString().slice(0, 10) + "T00:00:00Z";
    fetch(`${STRIDE}/siri_rides/list?siri_route__line_refs=${ref}&scheduled_start_time_from=${from}&scheduled_start_time_to=${today}T00:00:00Z&limit=1000`)
      .then(r => r.ok ? r.json() : Promise.reject(r.status))
      .then(rows => {
        const byHour = {};
        for (const r of rows) {
          if (!r.duration_minutes || !r.gtfs_ride__start_time || !r.gtfs_ride__end_time) continue;
          const plan = (Date.parse(r.gtfs_ride__end_time) - Date.parse(r.gtfs_ride__start_time)) / 1000;
          const extra = r.duration_minutes * 60 - plan;
          if (!(plan > 120) || extra < -600 || extra > 1800) continue;
          const h = Math.floor(ilSeconds(new Date(r.gtfs_ride__start_time)) / 3600);
          (byHour[h] = byHour[h] || []).push(Math.round(extra));
        }
        const v = { day: today, byHour };
        hist.set(ref, v); store.set(key, v);
      })
      .catch(() => setTimeout(() => hist.delete(ref), 10 * 60000));
  }
  function usualLate(line, dir, trip, mi) {
    const v = hist.get(dir.line_ref);
    if (!v || v === "loading") return null;
    const h = Math.floor(trip.dep / 3600);
    const xs = [].concat(v.byHour[h] || [], v.byHour[h - 1] || [], v.byHour[h + 1] || []).sort((a, b) => a - b);
    if (xs.length < 4) return null;
    const med = xs[xs.length >> 1] * (dir.off[mi] / (dir.dur || 1));
    return med >= 120 ? `📊 בדרך כלל בשעה הזו קו ${line.id} מאחר כ-${mins(med)} דק׳ עד התחנה שלך` : `📊 בדרך כלל בשעה הזו קו ${line.id} מגיע בזמן`;
  }

  function renderHero(line, dir, d, t) {
    const card = heroBox.querySelector(".hero");
    if (!card) return;
    const mi = mineIdx(line), s = dir.stops[mi], trip = d.trip;
    const q = sel => card.querySelector(sel);
    loadHistory(dir);
    const ow = state.onWay && d.tone !== "gone" && d.tone !== "shabbat" ? onWayView(line, dir, d, t, mi) : null;
    if (ow) {
      if (ow.level !== onWayLevel) {
        if (onWayLevel && (ow.level === "hurry" || ow.level === "late")) try { navigator.vibrate && navigator.vibrate([200, 100, 200]); } catch (e) {}
        if (onWayLevel === "board" && ow.level !== "board") { onWayLevel = null; setTimeout(() => { setOnWay(false); toast("נסיעה טובה! 🚌"); }); }
        else onWayLevel = ow.level;
      }
    }
    let tone = d.tone, chip = d.missedPrev ? "פספסתם — הבא בתור" : d.chip;
    let kicker, big, unit, sub, target = s, ring = 0;
    const stopsAway = trip && trip.phase !== "waiting" && trip.phase !== "done" && trip.atIdx !== mi ? mi - trip.lastIdx : null;
    const away = stopsAway > 0 ? (stopsAway === 1 ? "עוד תחנה אחת" : `עוד ${stopsAway} תחנות`) : "";
    if (ow) ({ tone, chip, kicker, big, unit, sub, ring } = ow);
    else if (d.tone === "ok" || d.tone === "prep") {
      const longWait = d.leave > 5400; // more than 1.5 hours: a clock time reads better than "304 min"
      kicker = longWait ? "צאו מהבית ב-" : "צאו מהבית בעוד";
      big = longWait ? fmtClock(t + d.leave) : mins(d.leave); unit = longWait ? "" : "דק׳";
      sub = `קו ${line.id} יגיע ל<b>${s[1]}</b> ב-${fmtClock(t + d.eta)}${trip.phase === "waiting" ? ` · יוצא מתחנת המוצא ב-${fmtClock(trip.dep + trip.delay)}` : ""}`;
      ring = Math.min(1, d.leave / 900);
    } else if (d.tone === "go") {
      kicker = d.eta > 0 ? "צאו עכשיו! האוטובוס בעוד" : "עלו לאוטובוס";
      big = d.eta > 0 ? mins(d.eta) : "כאן"; unit = d.eta > 0 ? "דק׳" : "";
      sub = d.eta > 0 ? `צאו עכשיו כדי להספיק ל<b>${s[1]}</b>` : `האוטובוס עומד ב<b>${s[1]}</b>`;
      ring = d.eta > 0 ? Math.min(1, d.eta / Math.max(60, (d.access || 0) + BUFFER)) : 1;
    } else if (d.tone === "catch") {
      target = dir.stops[d.catchIdx];
      kicker = "סעו ברכב לתחנה";
      big = target[1]; unit = "";
      sub = `תגיעו <b>${mins(d.margin)} דק׳ לפני</b> האוטובוס · נסיעה של כ-${mins(d.drive)} דק׳`;
    } else if (d.tone === "shabbat") {
      kicker = "בשבת האוטובוסים לא נוסעים";
      big = "שבת שלום"; unit = "";
      sub = `קו ${line.id} חוזר לנסוע במוצאי שבת. נתראה אז 🙂`;
    } else {
      const night = t > 20 * 3600 || t < 4 * 3600;
      kicker = night ? "לילה טוב 🌙 הנסיעה הראשונה" : "הנסיעה הבאה";
      big = d.next != null ? fmtClock(d.next) : "—"; unit = d.next != null ? tomorrowWord() : "";
      sub = `לקו ${line.id} אין עוד נסיעות היום בכיוון הזה`;
    }
    const isText = typeof big === "string" && big.length > 5 && !/^\d\d:\d\d$/.test(big);
    card.className = "hero tone-" + tone + (isText ? " no-ring" : "") + (ow ? " is-onway" : "");
    q(".chip-text").textContent = chip;
    q(".hero-kicker").textContent = kicker;
    setBig(card, big, unit);
    setRing(card, ring);
    q(".hero-sub").innerHTML = sub;
    const aw = q(".hero-away");
    aw.hidden = !away || !!ow;
    if (aw.textContent !== away) aw.textContent = away;
    renderDots(card, dir, ["catch", "gone", "shabbat"].includes(d.tone) ? null : trip, mi);

    const hint = q(".hero-hint"), h = !ow && trip && !trip.fresh && (tone === "ok" || tone === "prep") ? usualLate(line, dir, trip, mi) : null;
    hint.hidden = !h;
    if (h && hint.textContent !== h) hint.textContent = h;

    const owBtn = q("[data-onway]");
    owBtn.hidden = !state.onWay && !["ok", "prep", "go"].includes(d.tone);
    owBtn.classList.toggle("is-on", !!state.onWay);
    const owTxt = state.onWay ? "✓ סיום מעקב הליכה" : "🚶 יצאתי מהבית — תגיד לי אם אספיק";
    if (owBtn.textContent !== owTxt) owBtn.textContent = owTxt;

    const src = srcText(trip, t), note = q(".live-note");
    note.hidden = !trip || d.tone === "gone" || d.tone === "pick" || d.tone === "shabbat";
    note.classList.toggle("is-live", src.cls === "live");
    note.classList.toggle("is-stale", src.cls === "stale");
    note.classList.toggle("is-none", src.cls === "none");
    q(".src-badge").textContent = src.badge;
    q(".live-text").textContent = src.txt;

    const loc = q(".loc-row"), p = myPoint();
    loc.hidden = !!state.onWay;
    const html = state.loc.how === "minutes" || !p
      ? `<span>${state.loc.how !== "minutes" && !p ? "מאתר מיקום… בינתיים: " : ""}הזמן שלי עד התחנה</span>
         <span class="stepper"><button data-acc="1" aria-label="עוד דקה">+</button><b>${state.loc.minutes} דק׳</b><button data-acc="-1" aria-label="פחות דקה">−</button></span>`
      : `<span class="loc-ic">${state.loc.how === "point" ? HOME_SVG : PIN_SVG}</span><span><b>${mins(d.access || 0)} דק׳ הליכה</b> ${state.loc.how === "point" ? "מהבית" : "מהמיקום שלך"} לתחנה</span>`;
    const full = html + `<button class="link-btn" data-loc>${state.loc.how === "minutes" ? "לפי מיקום" : "שינוי"}</button>`;
    if (loc.dataset.html !== full) { loc.innerHTML = full; loc.dataset.html = full; }

    const waze = q("[data-waze]");
    waze.href = `https://waze.com/ul?ll=${target[2]},${target[3]}&navigate=yes`;
    waze.textContent = d.tone === "catch" ? "נווט לתחנה החלופית" : "נווט לתחנה ב-Waze";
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
    for (const id of state.lines) {
      const line = lineById(id), dir = dirOf(line), d = decisions.get(id);
      if (!d) continue;
      const primary = id === state.primary;
      const focusKey = d.trip ? d.trip.key : null;
      const active = tripsFor(dir, t).filter(x => (isActive(x) && !x.unseen) ||
        (primary && state.mode === "plan" && x.key === focusKey && x.phase === "waiting" && -x.e < 1800));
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
          }).on("click", () => { if (!primary) setPrimary(id); state.follow = true; syncFollow(); }).addTo(vehLayer);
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
        if (isFocus) followLL = ll;
        const el = v.marker.getElement();
        if (el) {
          const veh = el.firstElementChild;
          veh.querySelector(".veh-rot").style.transform = `rotate(${v.hdg}deg)`;
          veh.classList.toggle("is-stopped", trip.phase !== "moving");
          veh.classList.toggle("minor", !isFocus);
          veh.classList.toggle("is-live", trip.fresh && !DEMO);
          veh.classList.toggle("is-stale", !!trip.gps && !trip.fresh && !DEMO);
          veh.classList.toggle("is-est", !trip.gps && !DEMO); // timetable only: drawn see-through and dashed
          v.marker.setZIndexOffset(isFocus ? 1000 : primary ? 500 : 0);
          if (isFocus) {
            const txt = (trip.gps && trip.phase !== "waiting" ? `נקלט כאן לפני ${ago(trip.age)} · ` : "") + vehCallout(line, dir, trip, t), el2 = veh.querySelector(".veh-text");
            if (el2.textContent !== txt) el2.textContent = txt;
            placeCallout(veh, ll);
            const src = DEMO ? "הדגמה" : trip.fresh ? "LIVE" : trip.gps ? "GPS ישן" : "לפי לו״ז";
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

  const seg = document.getElementById("lineSeg");
  seg.removeAttribute("role");
  seg.innerHTML = `<button class="lines-btn" aria-haspopup="true" aria-expanded="false" aria-label="בחירת קווים"><span class="lb-badges"></span><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button>`;
  const linesBtn = seg.firstElementChild;
  const linesPop = document.createElement("div");
  linesPop.className = "view-pop lines-pop";
  linesPop.hidden = true;
  const ends = l => { const d = l.dirs.to || Object.values(l.dirs)[0]; return `${d.from.split("-")[0]} ↔ ${d.to.split("-")[0]}`; };
  linesPop.innerHTML = `<div class="vp-title">אילו קווים להציג <small>(אפשר כמה)</small></div>
    <div class="lp-grid">${DATA.lines.map(l => `<button data-line="${l.id}" style="--c:${l.color}" aria-pressed="false">
      <b>${l.id}</b><span>${ends(l)}</span><em class="lp-next"></em><i class="lp-check"></i></button>`).join("")}</div>
    <p class="vp-note">בחלונית למטה בוחרים על איזה קו להתמקד.</p>`;
  document.body.appendChild(linesPop);
  function renderLinesUi() {
    const ids = [state.primary].concat(state.lines.filter(x => x !== state.primary));
    const shown = ids.slice(0, 3);
    linesBtn.querySelector(".lb-badges").innerHTML = shown.map(id => `<b style="--c:${lineById(id).color}">${id}</b>`).join("")
      + (ids.length > shown.length ? `<em>+${ids.length - shown.length}</em>` : "");
    linesPop.querySelectorAll("[data-line]").forEach(b => {
      const on = state.lines.includes(b.dataset.line);
      b.classList.toggle("is-on", on);
      b.setAttribute("aria-pressed", String(on));
    });
  }
  // Next bus per line, so it is obvious which lines are worth showing right now.
  function lineNext(line) {
    const dir = dirOf(line), t = T(), trips = tripsFor(dir, t).filter(x => !x.unseen);
    const mi = state.mode === "plan" ? mineIdx(line) : null;
    const when = sec => sec < 60 ? "עכשיו" : sec < 5400 ? `בעוד ${mins(sec)} דק׳` : `ב-${fmtClock(t + sec)}`;
    if (mi != null) {
      const eta = trips.map(x => etaAt(dir, x, mi, t)).filter(e => e > -20).sort((a, b) => a - b)[0];
      if (eta != null) return { txt: `לתחנה שלך ${when(Math.max(0, eta))}`, idle: eta > 3600 };
    } else {
      const moving = trips.filter(isActive).length, w = trips.find(x => x.phase === "waiting");
      if (moving) return { txt: moving === 1 ? "אוטובוס אחד בדרך" : `${moving} אוטובוסים בדרך`, idle: false };
      if (w) { const sec = w.dep + w.delay - t; return { txt: `יוצא ${when(sec)}`, idle: sec > 3600 }; }
    }
    return { txt: shabbatNow(t) ? "שבת — אין נסיעות" : "אין עוד נסיעות היום", idle: true };
  }
  let linesNextAt = 0;
  function renderLinesNext(force) {
    if (linesPop.hidden || (!force && Date.now() - linesNextAt < 2000)) return;
    linesNextAt = Date.now();
    linesPop.querySelectorAll("[data-line]").forEach(b => {
      const n = lineNext(lineById(b.dataset.line));
      b.querySelector(".lp-next").textContent = n.txt;
      b.classList.toggle("is-idle", n.idle);
    });
  }
  const closeLines = () => { linesPop.hidden = true; linesBtn.setAttribute("aria-expanded", "false"); };
  linesBtn.addEventListener("click", e => {
    e.stopPropagation();
    if (!linesPop.hidden) return closeLines();
    closeSettings();
    renderLinesUi();
    linesPop.hidden = false;
    renderLinesNext(true);
    linesBtn.setAttribute("aria-expanded", "true");
  });
  linesPop.addEventListener("click", e => {
    e.stopPropagation();
    const b = e.target.closest("[data-line]");
    if (b) toggleLine(b.dataset.line);
  });
  document.addEventListener("click", () => { if (!linesPop.hidden) closeLines(); });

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
    toast("המיקום נשמר · זמן ההליכה לתחנה מחושב ממנו");
  });
  window.addEventListener("resize", () => { applyDensity(); applySheet(); });

  const relayout = () => { applyLayout(); applyPanel(); applySheet(); setTimeout(() => { map.invalidateSize(); applySheet(); fitVisible(true); }, 320); };
  sideMQ.addEventListener("change", relayout);

  // ---------- Settings popover ----------
  const viewPop = document.getElementById("viewPop"), btnView = document.getElementById("btnView");
  const prefOf = key => key === "mode" ? state.mode : key === "loc" ? state.loc.how
    : key === "rotate" ? (store.get("pref.rotate", "auto")) : store.get("pref." + key, "auto");
  const syncViewPop = () => {
    viewPop.querySelectorAll(".vp-opts").forEach(g => {
      const cur = prefOf(g.dataset.pref);
      g.querySelectorAll("button").forEach(b => b.classList.toggle("is-on", b.dataset.val === cur));
    });
    viewPop.querySelectorAll("[data-plan-only]").forEach(el => { el.hidden = state.mode !== "plan"; });
  };
  function openSettings(section) {
    viewPop.hidden = false;
    btnView.setAttribute("aria-expanded", "true");
    syncViewPop();
    const el = section && viewPop.querySelector(`[data-section="${section}"]`);
    if (el) el.scrollIntoView({ block: "nearest" });
  }
  const closeSettings = () => { viewPop.hidden = true; btnView.setAttribute("aria-expanded", "false"); };
  btnView.addEventListener("click", e => { e.stopPropagation(); closeLines(); viewPop.hidden ? openSettings() : closeSettings(); });
  viewPop.addEventListener("click", e => {
    e.stopPropagation();
    const b = e.target.closest("button[data-val]");
    if (!b) return;
    const key = b.closest(".vp-opts").dataset.pref, val = b.dataset.val;
    if (key === "mode") { setMode(val); syncViewPop(); return; }
    if (key === "loc") {
      if (val === "point") {
        closeSettings();
        state.pickingHome = true;
        document.body.classList.add("picking-home");
        if (!isSide()) { snap = 1; applySheet(); }
        toast("לחצו על המפה במקום שממנו יוצאים (למשל הבית)");
        return;
      }
      state.loc.how = val;
      saveLoc(); syncGeoWatch(); renderSlow(); syncViewPop();
      return;
    }
    if (key === "rotate") { setRotation(val); syncViewPop(); return; }
    if (key === "theme") { store.set("pref.theme", val); syncViewPop(); applyTheme(); return; }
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
  if (isInstalled) {
    splash.querySelector(".sp-go").hidden = true;
    requestAnimationFrame(() => {
      const started = Number(splash.querySelector(".sp-art").dataset.started);
      setTimeout(finishSplash, Math.max(0, 3000 - (performance.now() - started)));
    });
  } else {
    splash.querySelector(".sp-go").addEventListener("click", () => {
      enterFs();
      finishSplash();
    }, { once: true });
  }
  const onFsChange = () => {
    fsPill.hidden = isFs() || leavingOnPurpose || !fsSupported || isInstalled || document.body.contains(splash);
    if (!isFs()) leavingOnPurpose = false;
    setTimeout(() => { map.invalidateSize(); applySheet(); }, 200);
  };
  document.addEventListener("fullscreenchange", onFsChange);
  document.addEventListener("webkitfullscreenchange", onFsChange);
  fsPill.addEventListener("click", enterFs);

  const holdBtn = document.getElementById("fsExit");
  holdBtn.hidden = !fsSupported || isInstalled;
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

  // ---------- First time: 3 short steps (line → stop → how far I walk) ----------
  let obEl = null;
  function finishOnboard(msg) {
    obStep = 0;
    store.set("onboarded", true);
    if (obEl) obEl.hidden = true;
    if (msg) toast(msg);
  }
  function showOnboard(step) {
    obStep = step;
    if (!obEl) { obEl = document.createElement("div"); obEl.className = "onboard"; document.body.appendChild(obEl); }
    if (step === 2) {
      obEl.hidden = true;
      state.mode = "plan"; store.set("mode", "plan");
      switchContext();
      state.picking = true;
      buildSheet();
      if (!isSide()) { snap = 3; applySheet(); }
      return;
    }
    obEl.hidden = false;
    if (step === 1) {
      const chosen = new Set();
      let dir = state.dir;
      obEl.innerHTML = `<div class="ob-card">
        <div class="ob-step">שלב 1 מתוך 3</div>
        <h2>שלום! 👋 איזה קו אתם לוקחים?</h2>
        <p class="ob-p">אפשר לבחור יותר מאחד</p>
        <div class="ob-lines">${DATA.lines.map(l => `<button data-line="${l.id}" style="--c:${l.color}"><b>${l.id}</b><span>${ends(l)}</span></button>`).join("")}</div>
        <h3>ולאן בדרך כלל?</h3>
        <div class="ob-dir">${["to", "back"].map(k => `<button data-dir="${k}" class="${k === dir ? "is-on" : ""}">${k === "to" ? "יציאה מהקריה" : "חזרה לקריה"}</button>`).join("")}</div>
        <button class="ob-next" disabled>המשך</button>
        <button class="link-btn ob-skip">רק להסתכל על המפה</button>
      </div>`;
      const next = obEl.querySelector(".ob-next");
      obEl.querySelectorAll("[data-line]").forEach(b => b.addEventListener("click", () => {
        const id = b.dataset.line;
        if (chosen.has(id)) chosen.delete(id); else chosen.add(id);
        b.classList.toggle("is-on", chosen.has(id));
        next.disabled = !chosen.size;
      }));
      obEl.querySelectorAll("[data-dir]").forEach(b => b.addEventListener("click", () => {
        dir = b.dataset.dir;
        obEl.querySelectorAll("[data-dir]").forEach(x => x.classList.toggle("is-on", x === b));
      }));
      next.addEventListener("click", () => {
        state.lines = DATA.lines.map(l => l.id).filter(x => chosen.has(x));
        state.primary = state.lines[0];
        state.dir = dir;
        store.set("lines", state.lines); store.set("primary", state.primary); store.set("dir", dir);
        showOnboard(2);
      });
      obEl.querySelector(".ob-skip").addEventListener("click", () => { finishOnboard(); setMode("map"); });
    } else if (step === 3) {
      obEl.innerHTML = `<div class="ob-card">
        <div class="ob-step">שלב 3 מתוך 3</div>
        <h2>כמה זמן לוקח לכם להגיע לתחנה?</h2>
        <div class="ob-min"><button data-m="1" aria-label="עוד דקה">+</button><b></b><button data-m="-1" aria-label="פחות דקה">−</button></div>
        <button class="ob-next">סיום — בואו נתחיל</button>
        <button class="ob-gps">📍 עדיף לחשב לפי המיקום שלי</button>
      </div>`;
      const paint = () => { obEl.querySelector(".ob-min b").textContent = `${state.loc.minutes} דק׳ הליכה`; };
      paint();
      obEl.querySelectorAll("[data-m]").forEach(b => b.addEventListener("click", () => {
        state.loc.minutes = Math.max(1, Math.min(20, state.loc.minutes + +b.dataset.m));
        state.loc.how = "minutes"; saveLoc(); paint(); renderSlow();
      }));
      const done = "מוכן! 🎉 המספר הגדול אומר לכם בעוד כמה דקות לצאת מהבית";
      obEl.querySelector(".ob-next").addEventListener("click", () => { state.loc.how = "minutes"; saveLoc(); syncGeoWatch(); renderSlow(); finishOnboard(done); });
      obEl.querySelector(".ob-gps").addEventListener("click", () => { state.loc.how = "gps"; saveLoc(); syncGeoWatch(); renderSlow(); finishOnboard(done); });
    }
  }
  document.getElementById("obRestart").addEventListener("click", () => { closeSettings(); showOnboard(1); });

  // ---------- Loop ----------
  let last = performance.now(), slowAcc = 0;
  function tick(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (DEMO) state.simT += dt * SPEEDS[state.speedIdx];
    renderFast();
    slowAcc += dt;
    if (slowAcc > 0.25) { slowAcc = 0; renderSlow(); renderLinesNext(); }
    requestAnimationFrame(tick);
  }

  updateZoomClasses();
  applyTheme();
  setInterval(applyTheme, 60000);
  syncGeoWatch();
  if (!DEMO) applyUsualDir();
  switchContext();
  setInterval(() => { if (!document.hidden || alertsOn()) pollGps().then(renderSlow); }, POLL_MS);
  setInterval(() => { if (!document.hidden) pollBoard(); }, 15000);
  setInterval(renderBoard, 1000);
  setInterval(checkAlerts, 5000);
  let hiddenAt = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (hiddenAt && Date.now() - hiddenAt > 30 * 60000 && applyUsualDir()) switchContext();
    pollGps().then(renderSlow); pollBoard();
  });
  // Count the direction actually used (after a minute), so the app learns your routine.
  setTimeout(() => learnDir(state.dir), 60000);
  if (!store.get("onboarded", false)) {
    if (store.get("lines", null) == null && !DEMO) showOnboard(1);
    else store.set("onboarded", true);
  }
  // A tiny tap feel on buttons (phones that support vibration).
  document.addEventListener("click", e => { if (e.target.closest("button") && navigator.vibrate) try { navigator.vibrate(8); } catch (x) {} }, true);
  requestAnimationFrame(tick);
})();
