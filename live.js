(function () {
  "use strict";

  const DATA = window.KA_DATA;
  const params = new URLSearchParams(location.search);
  const DEMO_T = (() => { const m = /^(\d\d):(\d\d)$/.exec(params.get("t") || ""); return m ? m[1] * 3600 + m[2] * 60 : null; })();
  const DEMO = DEMO_T != null || params.has("demo");
  const SPEEDS = [10, 30, 1];
  const BUFFER = 60;                 // spare seconds when leaving home
  const CAR_MS = 8.3, PARK = 60;     // ~30 km/h in town + a minute to stop the car
  const STRIDE = "https://open-bus-stride-api.hasadna.org.il";
  const POLL_MS = 30000;

  const BUS_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" fill="currentColor" d="M7 2h10a3 3 0 0 1 3 3v11.5a1.5 1.5 0 0 1-1 1.41V20a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1v-1.5H8V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-2.09a1.5 1.5 0 0 1-1-1.41V5a3 3 0 0 1 3-3zM6.5 5.5v5.5h11V5.5zM8 13.5a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5zm8 0a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5z"/></svg>`;
  const PERSON_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M13.5 5.5c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zM9.8 8.9L7 23h2.1l1.8-8 2.1 2v6h2v-7.5l-2.1-2 .6-3C14.8 12 16.8 13 19 13v-2c-1.9 0-3.5-1-4.3-2.4l-1-1.6c-.4-.6-1-1-1.7-1-.3 0-.5.1-.8.1L6 8.3V13h2V9.6l1.8-.7"/></svg>`;
  const CAR_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.5 16c-.83 0-1.5-.67-1.5-1.5S5.67 13 6.5 13s1.5.67 1.5 1.5S7.33 16 6.5 16zm11 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM5 11l1.5-4.5h11L19 11H5z"/></svg>`;
  const PIN_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"/></svg>`;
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
  const fmtEta = s => s < 45 ? "מגיע" : mins(s) + " דק׳";

  const lineById = id => DATA.lines.find(l => l.id === id) || DATA.lines[0];
  const state = {
    lineId: lineById(store.get("line", "21")).id,
    dir: store.get("dir", "to"),
    mine: store.get("mine", {}),
    access: store.get("access", 5),
    speedIdx: 0,
    simT: DEMO ? (DEMO_T != null ? DEMO_T : 7 * 3600 + 50 * 60) : nowIL(),
    follow: false,
    showPassed: false,
    picking: false,
    lastTone: null,
    gps: new Map(), gpsAt: 0, gpsError: false, gpsRef: null
  };
  const T = () => DEMO ? state.simT : nowIL();
  const curLine = () => lineById(state.lineId);
  const curDir = () => { const l = curLine(); return l.dirs[state.dir] || l.dirs.to || Object.values(l.dirs)[0]; };
  const ctxKey = () => `${state.lineId}|${state.dir}`;
  const mineIdx = () => {
    const code = state.mine[ctxKey()];
    const i = curDir().stops.findIndex(s => s[0] === code);
    return i < 0 ? null : i;
  };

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
  const driveSec = (a, b) => dist(stopLL(a), stopLL(b)) * 1.35 / CAR_MS + PARK;

  function prepareDir(dir) {
    if (dir.cum) return dir;
    const c = dir.shape, cum = [0];
    for (let i = 1; i < c.length; i++) cum.push(cum[i - 1] + dist(c[i - 1], c[i]));
    const total = cum[cum.length - 1];
    const k = total / (dir.legs.reduce((s, l) => s + l, 0) || 1);
    const stopD = [0];
    dir.legs.forEach(l => stopD.push(stopD[stopD.length - 1] + l * k));
    const off = dir.stops.map(s => s[4]);
    return Object.assign(dir, { cum, total, stopD, off, dur: off[off.length - 1] });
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
    const p = [lat, lon], cosL = Math.cos(lat * rad);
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
    return dir.departures.map(dep => {
      const g = state.gpsRef === dir.line_ref ? state.gps.get(dep) : null;
      const delay = g ? g.delay : 0;
      const e = t - dep - delay;
      let lastIdx = -1;
      for (let j = 0; j < dir.off.length && dir.off[j] <= e; j++) lastIdx = j;
      const atIdx = lastIdx >= 0 && e - dir.off[lastIdx] < 20 ? lastIdx : null;
      const phase = e < 0 ? "waiting" : e > dir.dur + 20 ? "done" : atIdx != null ? "stop" : "moving";
      return { dep, delay, gps: g, e, d: distAtElapsed(dir, e), lastIdx, nextIdx: lastIdx + 1, atIdx, phase };
    });
  }
  const etaAt = (dir, trip, j, t) => trip.dep + trip.delay + dir.off[j] - t;

  function findCatch(dir, trip, mi, t) {
    const from = dir.stops[mi];
    for (let j = Math.max(mi + 1, trip.nextIdx); j < dir.stops.length; j++) {
      const drive = driveSec(from, dir.stops[j]), margin = etaAt(dir, trip, j, t) - drive;
      if (margin >= 60) return { catchIdx: j, margin, drive };
    }
    return null;
  }

  // The one question parents have: what do I do right now?
  function decide(dir, t) {
    const mi = mineIdx();
    const trips = tripsFor(dir, t);
    if (mi == null) return { tone: "pick", trips, trip: trips.find(x => x.phase !== "done") || trips[0] };
    const access = state.access * 60;
    const future = trips.filter(x => etaAt(dir, x, mi, t) > -20);
    const rate = (trip, extra) => {
      const eta = etaAt(dir, trip, mi, t), leave = eta - access - BUFFER;
      if (eta <= 20) return Object.assign({ tone: "go", chip: "האוטובוס בתחנה שלך", trip, eta: 0 }, extra);
      if (leave > 180) return Object.assign({ tone: "ok", chip: "יש זמן", trip, eta, leave }, extra);
      if (leave > 0) return Object.assign({ tone: "prep", chip: "מתכוננים לצאת", trip, eta, leave }, extra);
      if (eta > access) return Object.assign({ tone: "go", chip: "צאו עכשיו", trip, eta }, extra);
      return null;
    };
    const t1 = future[0];
    if (t1) {
      const r1 = rate(t1);
      if (r1) return Object.assign(r1, { trips });
      const c = findCatch(dir, t1, mi, t);
      if (c) return Object.assign({ tone: "catch", chip: "לא תספיקו ברגל — יש פתרון", trip: t1, trips }, c);
      const t2 = future[1];
      const r2 = t2 && rate(t2, { missedPrev: true });
      if (r2) return Object.assign(r2, { trips });
    }
    const passed = [...trips].reverse().find(x => x.phase !== "done" && x.phase !== "waiting" && etaAt(dir, x, mi, t) <= -20);
    const c = passed && findCatch(dir, passed, mi, t);
    if (c) return Object.assign({ tone: "catch", chip: "פספסתם — יש פתרון", trip: passed, trips }, c);
    return { tone: "gone", chip: "אין עוד נסיעות היום", trips, trip: trips[trips.length - 1], next: dir.departures[0] };
  }

  // ---------- Live GPS from Open Bus Stride (about 5–8 minutes behind real time) ----------
  async function pollGps() {
    if (DEMO) return;
    const dir = curDir(), ref = dir.line_ref;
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
        const recDate = new Date(r.recorded_at_time);
        if (Math.abs(recDate - Date.now()) > 3600e3) continue; // feed sometimes carries bogus far-future rows
        if (!latest.has(r.siri_ride__id)) latest.set(r.siri_ride__id, r);
      }
      const gps = new Map();
      for (const r of latest.values()) {
        const sched = ilSeconds(new Date(r.siri_ride__scheduled_start_time));
        const dep = dir.departures.reduce((b, x) => Math.abs(x - sched) < Math.abs(b - sched) ? x : b, Infinity);
        if (Math.abs(dep - sched) > 300) continue;
        const rec = ilSeconds(new Date(r.recorded_at_time));
        const d = project(dir, r.lat, r.lon);
        let delay = rec - (dep + schedOffsetAt(dir, d));
        // Still at the terminus before departure time: not early, just waiting.
        if (d < 150) delay = Math.max(0, delay);
        delay = Math.max(-600, Math.min(2400, delay));
        gps.set(dep, { delay, rec, d });
      }
      if (curDir().line_ref !== ref) return;
      Object.assign(state, { gps, gpsAt: Date.now(), gpsError: false, gpsRef: ref });
    } catch (e) {
      state.gpsError = true;
    }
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
  base.getMaplibreMap().once("load", () => {
    const gl = base.getMaplibreMap();
    gl.getStyle().layers.forEach(l => {
      if (l.layout && l.layout["text-field"]) gl.setLayoutProperty(l.id, "text-field", ["coalesce", ["get", "name:he"], ["get", "name"]]);
    });
  });
  const updateZoomClasses = () => {
    const z = map.getZoom(), c = map.getContainer();
    c.classList.toggle("hide-labels", z < 16);
    c.classList.toggle("hide-arrows", z < 14.5);
    c.style.setProperty("--vs", Math.max(.6, Math.min(1.3, Math.pow(2, (z - 16) * .55))).toFixed(2));
  };
  map.on("zoomend", updateZoomClasses);

  let route = null;        // map layers for the current line+direction
  const vehicles = new Map(); // dep -> { marker, hdg }
  const vehLayer = L.layerGroup().addTo(map);

  function buildRoute() {
    if (route) map.removeLayer(route.layer);
    vehLayer.clearLayers();
    vehicles.clear();
    const line = curLine(), dir = curDir(), color = line.color;
    const layer = L.layerGroup();
    L.polyline(dir.shape, { color, weight: 18, opacity: .13, lineCap: "round", lineJoin: "round", interactive: false }).addTo(layer);
    L.polyline(dir.shape, { color: "#fff", weight: 11, lineCap: "round", lineJoin: "round", interactive: false }).addTo(layer);
    const passedLine = L.polyline([], { color: "#94a3b8", weight: 6, lineCap: "round", lineJoin: "round", interactive: false }).addTo(layer);
    const aheadLine = L.polyline(dir.shape, { color, weight: 6, lineCap: "round", lineJoin: "round", interactive: false }).addTo(layer);
    const trail = [.1, .2, .32, .5].map(o => L.polyline([], { color, weight: 12, opacity: o, lineCap: "butt", interactive: false }).addTo(layer));
    const arrows = [];
    for (let d = 200; d < dir.total - 80; d += 450) {
      const p = pointAt(dir, d);
      const m = L.marker(p.ll, {
        interactive: false, keyboard: false,
        icon: L.divIcon({ className: "", iconSize: [14, 14], html: `<div class="dir-arrow" style="transform:rotate(${headingAt(dir, d)}deg)"></div>` })
      }).addTo(layer);
      arrows.push({ d, m });
    }
    const signs = dir.stops.map((s, i) => L.marker(stopLL(s), {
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
      .on("click", () => state.picking || mineIdx() == null ? setMine(i) : focusStop(i, true))
      .addTo(layer));
    const nextRing = L.marker(stopLL(dir.stops[0]), {
      interactive: false, keyboard: false, zIndexOffset: -100,
      icon: L.divIcon({ className: "", iconSize: [60, 60], html: `<div class="next-ring-wrap"><div class="next-ring" style="--c:${color}"></div></div>` })
    }).addTo(layer);
    layer.addTo(map);
    route = { layer, passedLine, aheadLine, trail, arrows, signs, nextRing, color };
  }

  function paintSigns(d, dir, t) {
    const mi = mineIdx(), ci = d.catchIdx;
    const trip = d.trip;
    route.signs.forEach((m, i) => {
      const el = m.getElement();
      if (!el) return;
      const gone = trip && trip.phase !== "waiting" && i <= trip.lastIdx && i !== trip.atIdx;
      const here = trip && trip.atIdx === i;
      const eta = trip ? etaAt(dir, trip, i, t) : Infinity;
      el.classList.toggle("gone", !!gone);
      el.classList.toggle("next", !!trip && i === trip.nextIdx && trip.phase !== "done");
      el.classList.toggle("here", !!here);
      el.classList.toggle("soon", !gone && !here && eta < 45);
      const led = gone ? "" : here ? "●●●" : eta < 45 ? "מגיע" : eta > 5940 ? fmtClock(t + eta) : mins(eta) + "′";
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
  const root = document.documentElement;
  const sheet = document.getElementById("sheet");
  const grab = document.getElementById("sheetGrab");
  const body = document.getElementById("sheetBody");
  const heroBox = document.getElementById("mineCards");
  // Side panel on wide screens and on phones turned sideways, unless the user picked a position.
  const sideMQ = matchMedia("(min-width: 900px), (orientation: landscape) and (max-height: 560px)");
  const isSide = () => root.classList.contains("is-side");
  const pref = (k, d) => store.get("pref." + k, d);
  const DENSITY = { normal: 1, compact: .85, mini: .72 };
  function applyLayout() {
    const p = pref("layout", "auto");
    const side = p === "auto" ? (sideMQ.matches ? "right" : null) : p === "bottom" ? null : p;
    root.classList.toggle("is-side", !!side);
    root.classList.toggle("side-left", side === "left");
  }
  // Same trick as Chrome's "desktop site": widen the layout viewport so everything renders smaller.
  function applyDensity() {
    const s = DENSITY[pref("density", "normal")];
    const w = s === 1 ? "device-width" : Math.round(screen.width / s);
    document.querySelector('meta[name="viewport"]').setAttribute("content", `width=${w}, initial-scale=${s}, viewport-fit=cover`);
  }
  applyLayout();
  applyDensity();
  let snap = 0; // 0 = peek, 1 = half, 2 = full

  function snapHeights() {
    const vh = window.innerHeight;
    return [Math.min(grab.offsetHeight + 4, vh * 0.5), vh * 0.5, vh * 0.88];
  }
  function applySheet(h) {
    if (h == null) h = snapHeights()[snap];
    root.style.setProperty("--sheet-h", h + "px");
    document.body.classList.toggle("sheet-tall", !isSide() && h > window.innerHeight * 0.6);
  }
  function mapPadding() {
    if (isSide()) {
      const w = sheet.offsetWidth + 36;
      return root.classList.contains("side-left") ? { tl: [w, 76], br: [60, 30] } : { tl: [60, 76], br: [w, 30] };
    }
    const h = parseFloat(getComputedStyle(root).getPropertyValue("--sheet-h")) || 200;
    return { tl: [100, 110], br: [100, h + 30] };
  }
  let lastDecision = null;
  function fitVisible(focus) {
    const dir = curDir(), b = L.latLngBounds([]);
    const mi = mineIdx();
    if (focus && mi != null && lastDecision) {
      b.extend(stopLL(dir.stops[mi]));
      if (lastDecision.trip && lastDecision.trip.phase !== "done") b.extend(pointAt(dir, lastDecision.trip.d).ll);
      if (lastDecision.catchIdx != null) b.extend(stopLL(dir.stops[lastDecision.catchIdx]));
    }
    if (!b.isValid() || b.getNorthEast().equals(b.getSouthWest())) dir.shape.forEach(c => b.extend(c));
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
      applySheet(Math.max(hs[0], Math.min(hs[2], startH + startY - e.clientY)));
    });
    const end = e => {
      if (!dragging) return;
      dragging = false; sheet.classList.remove("dragging");
      const moved = startY - e.clientY;
      if (Math.abs(moved) < 6) snap = (snap + 1) % 3;
      else {
        const h = startH + moved, hs = snapHeights();
        snap = hs.reduce((best, v, i) => Math.abs(v - h) < Math.abs(hs[best] - h) ? i : best, 0);
      }
      applySheet();
      if (snap > 0) scrollToBus();
    };
    grab.addEventListener("pointerup", end);
    grab.addEventListener("pointercancel", end);
  })();

  // ---------- Hero card / stop picker ----------
  let rows = [], busChip = null, passedToggle = null;

  function buildSheet() {
    const line = curLine(), dir = curDir();
    heroBox.innerHTML = "";
    body.innerHTML = "";
    rows = []; busChip = null; passedToggle = null;
    root.style.setProperty("--line-c", line.color);

    const ctx = document.createElement("div");
    ctx.className = "ctx";
    const dirs = Object.keys(line.dirs);
    ctx.innerHTML = `<div class="dir-seg">${dirs.map(k => `<button data-dir="${k}" class="${k === state.dir ? "is-on" : ""}">${k === "to" ? "יציאה מהקריה" : "חזרה לקריה"}</button>`).join("")}</div>
      ${mineIdx() != null && !state.picking ? `<button class="link-btn" data-change>החלפת תחנה</button>` : ""}`;
    ctx.querySelectorAll("[data-dir]").forEach(b => b.addEventListener("click", () => setDir(b.dataset.dir)));
    const ch = ctx.querySelector("[data-change]");
    if (ch) ch.addEventListener("click", () => { state.picking = true; buildSheet(); if (!isSide()) { snap = 2; applySheet(); } });
    heroBox.appendChild(ctx);

    if (state.picking || mineIdx() == null) { buildPicker(line, dir); requestAnimationFrame(() => applySheet()); return; }

    const card = document.createElement("div");
    card.className = "hero";
    card.style.setProperty("--c", line.color);
    card.innerHTML = `
      <div class="hero-top">
        <span class="chip"><i></i><span class="chip-text"></span></span>
        <span class="hero-line">${BUS_SVG}${line.id}</span>
      </div>
      <div class="hero-main"><div class="hero-kicker"></div><div class="hero-big"><b></b><span></span></div></div>
      <div class="hero-sub"></div>
      <div class="hero-track"><i></i><span class="hero-track-bus">${BUS_SVG}</span><span class="hero-track-end"></span></div>
      <div class="live-note"><span class="live"><i></i><i></i></span><span class="live-text"></span></div>
      <div class="hero-access">
        <span>הזמן שלי עד התחנה</span>
        <span class="stepper"><button data-acc="1" aria-label="עוד דקה">+</button><b></b><button data-acc="-1" aria-label="פחות דקה">−</button></span>
      </div>
      <div class="hero-actions">
        <a class="btn btn-primary" target="_blank" rel="noopener noreferrer" data-waze></a>
        <button class="btn" data-show>הצג במפה</button>
      </div>`;
    card.querySelectorAll("[data-acc]").forEach(b => b.addEventListener("click", () => {
      state.access = Math.max(1, Math.min(20, state.access + +b.dataset.acc));
      store.set("access", state.access);
      renderSlow();
    }));
    card.querySelector("[data-show]").addEventListener("click", () => {
      const d = lastDecision;
      focusStop(d && d.catchIdx != null ? d.catchIdx : mineIdx(), false);
    });
    heroBox.appendChild(card);

    const head = document.createElement("div");
    head.className = "tl-head";
    head.innerHTML = `<span style="color:${line.color}">קו ${line.id}</span><small>${dir.from.split("-")[0]} ← ${dir.to.split("-")[0]} · ${dir.stops.length} תחנות</small>`;
    const wrap = document.createElement("div");
    wrap.className = "tl-wrap";
    wrap.style.setProperty("--c", line.color);
    const ul = document.createElement("ul");
    ul.className = "tl";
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
        <button class="tl-star" aria-label="קבע כתחנה שלי">★</button>`;
      li.addEventListener("click", () => focusStop(i, false));
      li.querySelector(".tl-star").addEventListener("click", e => { e.stopPropagation(); setMine(i); });
      ul.appendChild(li);
      return li;
    });
    busChip = document.createElement("div");
    busChip.className = "tl-bus";
    busChip.innerHTML = vehSvg(line.color);
    wrap.append(ul, busChip);
    const note = document.createElement("p");
    note.className = "data-note";
    note.textContent = `לוח זמנים: משרד התחבורה (${DATA.date.split("-").reverse().join(".")}). מיקומים: Open Bus / הסדנא לידע ציבורי.`;
    body.append(head, wrap, note);
    requestAnimationFrame(() => applySheet());
  }

  function buildPicker(line, dir) {
    const box = document.createElement("div");
    box.className = "picker";
    box.style.setProperty("--c", line.color);
    box.innerHTML = `
      <div class="pk-title">באיזו תחנה עולים?</div>
      <div class="pk-sub">קו ${line.id} · ${dir.from.split("-")[0]} ← ${dir.to.split("-")[0]}</div>
      <button class="btn btn-primary pk-near">${PIN_SVG}התחנה הכי קרובה אליי</button>
      <input class="pk-search" type="search" placeholder="חיפוש לפי שם תחנה או רחוב" aria-label="חיפוש תחנה">
      <p class="pk-hint">אפשר גם ללחוץ על תחנה במפה</p>
      ${mineIdx() != null ? `<button class="link-btn pk-cancel">ביטול</button>` : ""}`;
    heroBox.appendChild(box);
    const list = document.createElement("ul");
    list.className = "pk-list";
    body.appendChild(list);
    let dists = null;
    const draw = () => {
      const q = box.querySelector(".pk-search").value.trim();
      let items = dir.stops.map((s, i) => ({ s, i, km: dists ? dists[i] : null }))
        .filter(x => !q || x.s[1].includes(q) || String(x.s[0]).includes(q));
      if (dists) items.sort((a, b) => a.km - b.km);
      list.innerHTML = items.map(x => `<li data-i="${x.i}"><span class="pk-dot"></span><span class="pk-tx"><b>${x.s[1]}</b><small>${x.s[5]} · תחנה ${x.s[0]}</small></span>${x.km != null ? `<span class="pk-km">${x.km < 1 ? Math.round(x.km * 1000) + " מ׳" : x.km.toFixed(1) + " ק״מ"}</span>` : ""}</li>`).join("")
        || `<li class="pk-empty">לא נמצאה תחנה</li>`;
    };
    list.addEventListener("click", e => { const li = e.target.closest("li[data-i]"); if (li) setMine(+li.dataset.i); });
    box.querySelector(".pk-search").addEventListener("input", draw);
    const cancel = box.querySelector(".pk-cancel");
    if (cancel) cancel.addEventListener("click", () => { state.picking = false; buildSheet(); renderSlow(); });
    box.querySelector(".pk-near").addEventListener("click", () => {
      if (!navigator.geolocation) return toast("הדפדפן לא תומך במיקום");
      toast("מאתר מיקום…");
      navigator.geolocation.getCurrentPosition(pos => {
        const me = [pos.coords.latitude, pos.coords.longitude];
        dists = dir.stops.map(s => dist(me, stopLL(s)) / 1000);
        draw();
        toast("התחנות מסודרות לפי מרחק ממך");
      }, () => toast("לא הצלחנו לקבל מיקום — אפשר לבחור מהרשימה"), { enableHighAccuracy: true, timeout: 10000 });
    });
    draw();
  }

  function setMine(i) {
    state.mine[ctxKey()] = curDir().stops[i][0];
    store.set("mine", state.mine);
    state.picking = false;
    state.lastTone = null;
    route.signs.forEach(m => { const el = m.getElement(); if (el) el.dataset.kind = "x"; });
    buildSheet();
    renderSlow();
    if (!isSide()) { snap = 0; applySheet(); }
    requestAnimationFrame(() => fitVisible(true));
  }

  function setLine(id) {
    state.lineId = id;
    store.set("line", id);
    if (!curLine().dirs[state.dir]) state.dir = Object.keys(curLine().dirs)[0];
    switchContext();
  }
  function setDir(dir) {
    state.dir = dir;
    store.set("dir", dir);
    switchContext();
  }
  function switchContext() {
    state.gps = new Map(); state.gpsRef = null; state.lastTone = null; state.picking = false;
    document.querySelectorAll(".seg-btn").forEach(b => b.classList.toggle("is-on", b.dataset.line === state.lineId));
    buildRoute();
    buildSheet();
    renderSlow();
    pollGps().then(renderSlow);
    requestAnimationFrame(() => fitVisible(true));
  }

  function focusStop(i, fromMap) {
    const s = curDir().stops[i];
    state.follow = false; syncFollow();
    const p = mapPadding();
    map.flyTo(stopLL(s), Math.max(map.getZoom(), 16.5), { duration: .6 });
    map.once("moveend", () => map.panBy([(p.tl[0] - p.br[0]) / 2, (p.br[1] - p.tl[1]) / 2], { animate: true }));
    const row = rows[i];
    if (row) {
      row.classList.remove("flash"); void row.offsetWidth; row.classList.add("flash");
      if (fromMap) {
        if (!isSide() && snap === 0) { snap = 1; applySheet(); }
        row.scrollIntoView({ block: "center", behavior: "smooth" });
      }
    }
  }

  // ---------- Rendering ----------
  function vehCallout(dir, trip, t) {
    const mi = mineIdx();
    if (trip.phase === "waiting") return `יוצא ב-${fmtClock(trip.dep + trip.delay)}`;
    if (trip.phase === "done") return "סיים מסלול";
    if (mi != null && trip.atIdx === mi) return "בתחנה שלך";
    if (mi != null && trip.lastIdx < mi) return `${mins(etaAt(dir, trip, mi, t))} דק׳ אליך`;
    return trip.atIdx != null ? "עוצר בתחנה" : `הבאה: ${dir.stops[Math.min(trip.nextIdx, dir.stops.length - 1)][1]}`;
  }

  function renderSlow() {
    const t = T(), dir = curDir(), line = curLine();
    const d = decide(dir, t);
    lastDecision = d;
    const trip = d.trip;
    if (route && trip) {
      const p = pointAt(dir, trip.phase === "waiting" ? 0 : trip.d);
      route.passedLine.setLatLngs(trip.phase === "waiting" ? [] : dir.shape.slice(0, p.seg + 1).concat([p.ll]));
      route.aheadLine.setLatLngs([p.ll].concat(dir.shape.slice(p.seg + 1)));
      route.arrows.forEach(a => a.m.setOpacity(a.d > trip.d ? 1 : 0));
      route.trail.forEach((tl, k) => tl.setLatLngs(trip.phase === "moving" ? sliceRoute(dir, trip.d - 60 * (4 - k), trip.d - 60 * (3 - k)) : []));
      if (trip.nextIdx < dir.stops.length && trip.phase !== "done") route.nextRing.setLatLng(stopLL(dir.stops[trip.nextIdx])).setOpacity(1);
      else route.nextRing.setOpacity(0);
      paintSigns(d, dir, t);
    }
    document.getElementById("clockTime").textContent = fmtClock(t);

    if (d.tone === "pick" || !rows.length) return;
    const mi = mineIdx();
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
        : trip.atIdx === i ? `<span class="rt"><i></i><i></i></span>כאן`
        : `${trip.gps ? `<span class="rt"><i></i><i></i></span>` : ""}${fmtEta(eta)}<small>${fmtClock(t + eta)}</small>`;
    });
    passedToggle.hidden = passedCount < 2;
    passedToggle.textContent = state.showPassed ? "הסתר תחנות שעברו" : passedCount === 2 ? "תחנה אחת שעברה" : `${passedCount - 1} תחנות שעברו`;

    const rowMid = i => rows[i].offsetTop + rows[i].offsetHeight / 2 - 18;
    let top;
    if (!trip || trip.phase === "waiting") top = rowMid(0);
    else if (trip.phase === "done") top = rowMid(rows.length - 1);
    else if (trip.atIdx != null) top = rowMid(trip.atIdx);
    else {
      const a = trip.lastIdx, b = Math.min(trip.nextIdx, rows.length - 1);
      const f = (trip.e - dir.off[a]) / ((dir.off[b] - dir.off[a]) || 1);
      top = rowMid(a) + (rowMid(b) - rowMid(a)) * Math.max(0, Math.min(1, f));
    }
    busChip.style.top = top + "px";

    renderHero(line, dir, d, t);

    if (state.lastTone && state.lastTone !== d.tone) {
      const s = dir.stops[mi];
      if (d.tone === "go" && d.eta > 0) toast(`זמן לצאת! קו ${line.id} מגיע ל${s[1]} בעוד ${mins(d.eta)} דק׳`, "go");
      if (d.tone === "catch") toast(`סעו ל${dir.stops[d.catchIdx][1]} — תגיעו ${mins(d.margin)} דק׳ לפני קו ${line.id}`, "catch");
    }
    state.lastTone = d.tone;
  }

  function renderHero(line, dir, d, t) {
    const card = heroBox.querySelector(".hero");
    if (!card) return;
    const mi = mineIdx(), s = dir.stops[mi], trip = d.trip;
    const q = sel => card.querySelector(sel);
    card.className = "hero tone-" + d.tone;
    q(".chip-text").textContent = d.missedPrev ? "פספסתם — הבא בתור" : d.chip;
    let kicker, big, unit, sub, target = s;
    const away = trip ? mi - trip.lastIdx : 0;
    const awayTxt = trip && trip.phase !== "waiting" ? (away === 1 ? "תחנה אחת לפניך" : `${away} תחנות לפניך`) : `יוצא ב-${fmtClock(trip.dep + trip.delay)}`;
    if (d.tone === "ok" || d.tone === "prep") {
      kicker = "צאו מהבית בעוד";
      big = mins(d.leave); unit = "דק׳";
      sub = `קו ${line.id} יגיע ל<b>${s[1]}</b> ב-${fmtClock(t + d.eta)} · ${awayTxt}`;
    } else if (d.tone === "go") {
      kicker = d.eta > 0 ? "האוטובוס מגיע בעוד" : "עלו לאוטובוס";
      big = d.eta > 0 ? mins(d.eta) : "כאן"; unit = d.eta > 0 ? "דק׳" : "";
      sub = d.eta > 0 ? `צאו עכשיו כדי להספיק ל<b>${s[1]}</b>` : `האוטובוס עומד ב<b>${s[1]}</b>`;
    } else if (d.tone === "catch") {
      target = dir.stops[d.catchIdx];
      kicker = "סעו ברכב לתחנה";
      big = target[1]; unit = "";
      sub = `תגיעו <b>${mins(d.margin)} דק׳ לפני</b> האוטובוס · נסיעה של כ-${mins(d.drive)} דק׳`;
    } else {
      kicker = "הנסיעה הבאה";
      big = d.next != null ? fmtClock(d.next) : "—"; unit = d.next != null ? "מחר" : "";
      sub = `לקו ${line.id} אין עוד נסיעות היום בכיוון הזה`;
    }
    q(".hero-kicker").textContent = kicker;
    q(".hero-big b").textContent = big;
    q(".hero-big span").textContent = unit;
    q(".hero-big").classList.toggle("is-text", typeof big === "string" && !/^\d/.test(big));
    q(".hero-sub").innerHTML = sub;

    const showTrack = d.tone !== "catch" && d.tone !== "gone" && trip;
    q(".hero-track").hidden = !showTrack;
    if (showTrack) {
      const p = trip.phase === "waiting" ? 0 : Math.max(0, Math.min(1, trip.d / (dir.stopD[mi] || 1)));
      q(".hero-track i").style.width = p * 100 + "%";
      q(".hero-track-bus").style.insetInlineStart = `calc(${p * 100}% - 12px)`;
    }

    const note = q(".live-note");
    let txt, live = false;
    if (DEMO) txt = "מצב הדגמה · לפי לוח הזמנים";
    else if (trip && trip.gps) {
      live = true;
      const lag = Math.max(0, t - trip.gps.rec);
      const dl = trip.delay;
      txt = `GPS מלפני ${mins(lag)} דק׳ · ${dl > 90 ? `מאחר ${mins(dl)} דק׳` : dl < -90 ? `מקדים ${mins(-dl)} דק׳` : "בזמן"}`;
    } else if (state.gpsError) txt = "אין חיבור לנתוני GPS · לפי לוח הזמנים";
    else txt = "אין שידור GPS לנסיעה הזו · לפי לוח הזמנים";
    note.classList.toggle("is-live", live);
    q(".live-text").textContent = txt;

    const waze = q("[data-waze]");
    waze.href = `https://waze.com/ul?ll=${target[2]},${target[3]}&navigate=yes`;
    waze.textContent = d.tone === "catch" ? "נווט לתחנה החלופית" : "נווט לתחנה ב-Waze";
    q(".stepper b").textContent = state.access + " דק׳";
  }

  function renderFast() {
    const t = T(), dir = curDir(), line = curLine();
    const d = lastDecision;
    if (!d) return;
    const focusDep = d.trip ? d.trip.dep : null;
    const active = tripsFor(dir, t).filter(x => x.phase === "moving" || x.phase === "stop" ||
      (x.dep === focusDep && x.phase === "waiting" && -x.e < 1800));
    const seen = new Set();
    for (const trip of active) {
      seen.add(trip.dep);
      let v = vehicles.get(trip.dep);
      if (!v) {
        const marker = L.marker(pointAt(dir, trip.d).ll, {
          pane: "buses",
          icon: L.divIcon({
            className: "", iconSize: [160, 160], iconAnchor: [80, 80],
            html: `<div class="veh" style="--c:${line.color}">
              <div class="veh-ground"></div>
              <div class="veh-rot">${vehSvg(line.color)}</div>
              <div class="veh-callout"><b>${line.id}</b><span class="veh-text"></span><span class="live"><i></i><i></i></span></div>
            </div>`
          })
        }).on("click", () => { state.follow = true; syncFollow(); }).addTo(vehLayer);
        v = { marker, hdg: null };
        vehicles.set(trip.dep, v);
      }
      v.marker.setLatLng(pointAt(dir, trip.d).ll);
      const target = headingAt(dir, trip.d);
      if (v.hdg == null) v.hdg = target;
      v.hdg += (((target - v.hdg + 540) % 360) - 180) * 0.12;
      const el = v.marker.getElement();
      if (el) {
        const veh = el.firstElementChild;
        veh.querySelector(".veh-rot").style.transform = `rotate(${v.hdg}deg)`;
        veh.classList.toggle("is-stopped", trip.phase !== "moving");
        veh.classList.toggle("minor", trip.dep !== focusDep);
        veh.classList.toggle("no-gps", !trip.gps);
        v.marker.setZIndexOffset(trip.dep === focusDep ? 1000 : 0);
        if (trip.dep === focusDep) {
          const txt = vehCallout(dir, trip, t), el2 = veh.querySelector(".veh-text");
          if (el2.textContent !== txt) el2.textContent = txt;
        }
      }
    }
    for (const [dep, v] of vehicles) if (!seen.has(dep)) { vehLayer.removeLayer(v.marker); vehicles.delete(dep); }

    if (state.follow && d.trip) {
      const target = map.latLngToContainerPoint(pointAt(dir, d.trip.d).ll);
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
  seg.innerHTML = DATA.lines.map(l => `<button data-line="${l.id}" class="seg-btn" style="--c:${l.color}"><i></i>${l.id}</button>`).join("");
  seg.querySelectorAll(".seg-btn").forEach(b => b.addEventListener("click", () => setLine(b.dataset.line)));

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
  window.addEventListener("resize", () => applySheet());

  const relayout = () => { applyLayout(); applySheet(); setTimeout(() => { map.invalidateSize(); fitVisible(true); }, 320); };
  sideMQ.addEventListener("change", relayout);
  if (screen.orientation) screen.orientation.addEventListener("change", applyDensity);

  const viewPop = document.getElementById("viewPop"), btnView = document.getElementById("btnView");
  const syncViewPop = () => viewPop.querySelectorAll(".vp-opts").forEach(g => {
    const cur = pref(g.dataset.pref, g.dataset.pref === "layout" ? "auto" : "normal");
    g.querySelectorAll("button").forEach(b => b.classList.toggle("is-on", b.dataset.val === cur));
  });
  btnView.addEventListener("click", e => {
    e.stopPropagation();
    viewPop.hidden = !viewPop.hidden;
    btnView.setAttribute("aria-expanded", String(!viewPop.hidden));
    syncViewPop();
  });
  viewPop.addEventListener("click", e => {
    e.stopPropagation();
    const b = e.target.closest("button[data-val]");
    if (!b) return;
    const key = b.closest(".vp-opts").dataset.pref;
    store.set("pref." + key, b.dataset.val);
    syncViewPop();
    if (key === "layout") relayout(); else { applyDensity(); setTimeout(relayout, 200); }
  });
  document.addEventListener("click", () => { if (!viewPop.hidden) { viewPop.hidden = true; btnView.setAttribute("aria-expanded", "false"); } });

  // ---------- Full screen: tap to start, deliberate long-press to leave ----------
  const splash = document.getElementById("splash");
  const fsPill = document.getElementById("fsPill");
  const fsSupported = !!(root.requestFullscreen || root.webkitRequestFullscreen);
  const isInstalled = matchMedia("(display-mode: fullscreen), (display-mode: standalone)").matches || navigator.standalone;
  const isFs = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  let leavingOnPurpose = false;
  function enterFs() {
    const req = root.requestFullscreen || root.webkitRequestFullscreen;
    if (req) Promise.resolve(req.call(root, { navigationUI: "hide" })).catch(() => {});
  }
  if (isInstalled) splash.remove();
  else {
    splash.querySelector(".sp-ios").hidden = fsSupported;
    splash.querySelector(".sp-go").addEventListener("click", () => {
      enterFs();
      splash.classList.add("out");
      setTimeout(() => { splash.remove(); map.invalidateSize(); applySheet(); fitVisible(true); }, 350);
    });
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
      viewPop.hidden = true;
      toast("יצאתם ממסך מלא · אפשר לחזור מהכפתור למעלה");
      setTimeout(() => { fsPill.hidden = false; }, 400);
    }, 1500);
  };
  const holdCancel = () => { clearTimeout(holdTimer); holdBtn.classList.remove("holding"); };
  holdBtn.addEventListener("pointerdown", holdStart);
  ["pointerup", "pointerleave", "pointercancel"].forEach(ev => holdBtn.addEventListener(ev, holdCancel));

  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});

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
  switchContext();
  setInterval(() => { if (!document.hidden) pollGps().then(renderSlow); }, POLL_MS);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) pollGps().then(renderSlow); });
  requestAnimationFrame(tick);
})();
