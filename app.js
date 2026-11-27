(function () {
  "use strict";

  // [code, name, lat, lng] — taken from the existing site (verified Egged stops).
  const LINES = {
    "80": {
      id: "80", color: "#2563eb", route: window.ROUTE_80, startMin: 7 * 60 + 52, defaultMine: 6,
      stops: [
        ["42356", "כצנלסון/הנביאים", 32.800762, 35.106289],
        ["41747", "כצנלסון/ירושלים", 32.802714, 35.107686],
        ["41599", "רמז/ארלוזורוב", 32.805504, 35.109614],
        ["42854", "רמז/בית רבין", 32.806817, 35.110618],
        ["41601", "רמז/הציונות", 32.805787, 35.109703],
        ["42717", "הציונות/נורדאו", 32.806288, 35.106321],
        ["43058", "זבולון/מרכז קרית אתא", 32.805372, 35.102755],
        ["40507", "זבולון/התעלה", 32.804671, 35.098670],
        ["40509", "זבולון/שיבת ציון", 32.803975, 35.094417],
        ["43048", "זבולון/משה שרת", 32.803593, 35.091442],
        ["43046", "זבולון/נווה חן", 32.803198, 35.085213],
        ["40512", "זבולון/אנדרטת לחי", 32.802626, 35.080675],
        ["43056", "דרך חיפה/זבולון", 32.803193, 35.075884],
        ["43054", "דרך חיפה", 32.806636, 35.074020],
        ["43069", "דרך הדשנים/צומת קרית אתא", 32.810123, 35.070699],
        ["41296", "ההסתדרות/צומת קרית אתא", 32.811661, 35.071139]
      ]
    },
    "80א": {
      id: "80א", color: "#c026d3", route: window.ROUTE_80a, startMin: 7 * 60 + 55, defaultMine: 3,
      stops: [
        ["43060", "קופת חולים/העצמאות", 32.811370, 35.104583],
        ["42715", "המגינים/פינסקר", 32.808899, 35.106349],
        ["42097", "חנקין/רופין", 32.812117, 35.108071],
        ["41350", "הרצל/חנקין", 32.811648, 35.110927],
        ["41356", "איינשטיין/הצנחנים", 32.812757, 35.112790],
        ["40377", "י.ל. פרץ/פרישמן", 32.814089, 35.102692],
        ["42860", "אחי אילת/צומת קרית חיים", 32.817850, 35.076978],
        ["42861", "ביטוח לאומי/אחי אילת", 32.819002, 35.074706]
      ]
    }
  };

  const DWELL = 25;                 // seconds at each stop
  const SIM_START = (() => {
    const m = /[?&]t=(\d\d):(\d\d)/.exec(location.search);
    return m ? m[1] * 3600 + m[2] * 60 : 7 * 3600 + 48 * 60;
  })();
  const SPEEDS = [10, 30, 1];
  const BUFFER = 60;                // spare seconds when leaving home
  const CAR_MS = 8.3, PARK = 60;    // ~30 km/h in town + a minute to stop the car
  const BUS_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" fill="currentColor" d="M7 2h10a3 3 0 0 1 3 3v11.5a1.5 1.5 0 0 1-1 1.41V20a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1v-1.5H8V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-2.09a1.5 1.5 0 0 1-1-1.41V5a3 3 0 0 1 3-3zM6.5 5.5v5.5h11V5.5zM8 13.5a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5zm8 0a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5z"/></svg>`;
  const PERSON_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M13.5 5.5c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zM9.8 8.9L7 23h2.1l1.8-8 2.1 2v6h2v-7.5l-2.1-2 .6-3C14.8 12 16.8 13 19 13v-2c-1.9 0-3.5-1-4.3-2.4l-1-1.6c-.4-.6-1-1-1.7-1-.3 0-.5.1-.8.1L6 8.3V13h2V9.6l1.8-.7"/></svg>`;
  const CAR_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.5 16c-.83 0-1.5-.67-1.5-1.5S5.67 13 6.5 13s1.5.67 1.5 1.5S7.33 16 6.5 16zm11 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM5 11l1.5-4.5h11L19 11H5z"/></svg>`;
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

  const state = {
    filter: "both",
    speedIdx: 0,
    simT: SIM_START,
    follow: false,
    mine: JSON.parse(localStorage.getItem("concept80.mine") || "null") || { "80": LINES["80"].defaultMine, "80א": LINES["80א"].defaultMine },
    access: +localStorage.getItem("concept80.access") || 5,
    showPassed: false,
    lastTone: {}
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

  function prepare(line) {
    const c = line.route.coords, cum = [0];
    for (let i = 1; i < c.length; i++) cum.push(cum[i - 1] + dist(c[i - 1], c[i]));
    const total = cum[cum.length - 1];
    const k = total / line.route.legs.reduce((s, l) => s + l, 0);
    const stopD = [0];
    line.route.legs.forEach(l => stopD.push(stopD[stopD.length - 1] + l * k));
    // Simple timetable: slower inside town, faster on long legs.
    const arr = [0], dep = [DWELL];
    for (let i = 0; i < line.route.legs.length; i++) {
      const len = stopD[i + 1] - stopD[i];
      const v = len > 900 ? 10 : 5.5;
      arr.push(dep[i] + len / v);
      dep.push(arr[i + 1] + DWELL);
    }
    Object.assign(line, { cum, total, stopD, arr, dep, t0: line.startMin * 60 });
  }

  function pointAt(line, d) {
    const { cum, route: { coords } } = line;
    d = Math.max(0, Math.min(line.total, d));
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= d) lo = m; else hi = m; }
    const f = (d - cum[lo]) / ((cum[hi] - cum[lo]) || 1);
    const a = coords[lo], b = coords[hi];
    return { ll: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], seg: lo, hdg: bearing(a, b) };
  }

  function sliceRoute(line, d0, d1) {
    d0 = Math.max(0, d0); d1 = Math.min(line.total, d1);
    if (d1 <= d0) return [];
    const out = [pointAt(line, d0).ll];
    for (let i = 0; i < line.cum.length; i++) if (line.cum[i] > d0 && line.cum[i] < d1) out.push(line.route.coords[i]);
    out.push(pointAt(line, d1).ll);
    return out;
  }

  // Heading from a short look-ahead so the vehicle doesn't jitter on tiny OSRM segments.
  function headingAt(line, d) {
    const a = d + 30 <= line.total ? d : line.total - 30;
    return bearing(pointAt(line, a).ll, pointAt(line, a + 30).ll);
  }

  function busState(line, simT) {
    const t = simT - line.t0, n = line.stops.length;
    if (t < 0) return { phase: "waiting", d: 0, lastIdx: -1, nextIdx: 0, t };
    if (t > line.dep[n - 1]) return { phase: "done", d: line.total, lastIdx: n - 1, nextIdx: n, t };
    for (let i = 0; i < n; i++) {
      if (t <= line.dep[i]) {
        if (t >= line.arr[i]) return { phase: "stop", d: line.stopD[i], lastIdx: i, nextIdx: i + 1, atIdx: i, t };
        let f = (t - line.dep[i - 1]) / (line.arr[i] - line.dep[i - 1]);
        f = f * f * (3 - 2 * f); // ease in/out between stops
        return { phase: "moving", d: line.stopD[i - 1] + (line.stopD[i] - line.stopD[i - 1]) * f, lastIdx: i - 1, nextIdx: i, frac: f, t };
      }
    }
  }

  const etaSec = (line, idx, bs) => line.arr[idx] - bs.t;
  const fmtClock = s => { s = Math.floor(s); return String(Math.floor(s / 3600) % 24).padStart(2, "0") + ":" + String(Math.floor(s / 60) % 60).padStart(2, "0"); };
  const fmtEta = s => s < 45 ? "מגיע" : Math.round(s / 60) + " דק׳";
  const mins = s => Math.max(1, Math.round(s / 60));
  const stopLL = s => [s[2], s[3]];
  const driveSec = (a, b) => dist(stopLL(a), stopLL(b)) * 1.35 / CAR_MS + PARK;

  // The one question parents have: what do I do right now?
  function decide(line, bs) {
    const mi = state.mine[line.id], access = state.access * 60;
    const passed = bs.phase === "done" || bs.lastIdx > mi || (bs.lastIdx === mi && bs.phase === "moving");
    const eta = etaSec(line, mi, bs), leave = eta - access - BUFFER;
    if (bs.phase === "stop" && bs.atIdx === mi) return { tone: "go", chip: "האוטובוס בתחנה שלך", eta: 0 };
    if (!passed && leave > 180) return { tone: "ok", chip: "יש זמן", eta, leave };
    if (!passed && leave > 0) return { tone: "prep", chip: "מתכוננים לצאת", eta, leave };
    if (!passed && eta > access) return { tone: "go", chip: "צאו עכשיו", eta };
    const from = line.stops[mi];
    for (let j = Math.max(mi + 1, bs.nextIdx); j < line.stops.length; j++) {
      const drive = driveSec(from, line.stops[j]), margin = etaSec(line, j, bs) - drive;
      if (margin >= 60) return { tone: "catch", chip: passed ? "פספסתם — יש פתרון" : "לא תספיקו ברגל — יש פתרון", catchIdx: j, margin, drive };
    }
    return { tone: "gone", chip: "האוטובוס כבר עבר", next: line.t0 + 20 * 60 };
  }

  // ---------- Map ----------
  maplibregl.setRTLTextPlugin("https://unpkg.com/@mapbox/mapbox-gl-rtl-text@0.3.0/dist/mapbox-gl-rtl-text.js", true);
  const map = L.map("map", { zoomControl: false, attributionControl: true, zoomSnap: 0.25 }).setView([32.808, 35.092], 14);
  const base = L.maplibreGL({
    style: "https://tiles.openfreemap.org/styles/positron",
    attribution: '<a href="https://openfreemap.org">OpenFreeMap</a> &copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>'
  }).addTo(map);
  map.attributionControl.setPrefix(false);
  map.createPane("buses").style.zIndex = 700;
  // Prefer Hebrew street/place names over the style's Latin labels.
  base.getMaplibreMap().once("load", () => {
    const gl = base.getMaplibreMap();
    gl.getStyle().layers.forEach(l => {
      if (l.layout && l.layout["text-field"]) gl.setLayoutProperty(l.id, "text-field", ["coalesce", ["get", "name:he"], ["get", "name"]]);
    });
  });

  const updateLabels = () => {
    const z = map.getZoom(), c = map.getContainer();
    c.classList.toggle("hide-labels", z < 16);
    c.classList.toggle("hide-arrows", z < 14.5);
    c.style.setProperty("--vs", Math.max(.6, Math.min(1.3, Math.pow(2, (z - 16) * .55))).toFixed(2));
  };
  map.on("zoomend", updateLabels);

  for (const line of Object.values(LINES)) {
    prepare(line);
    const coords = line.route.coords;
    line.layer = L.layerGroup();
    line.aheadGlow = L.polyline(coords, { color: line.color, weight: 18, opacity: .13, lineCap: "round", lineJoin: "round", interactive: false }).addTo(line.layer);
    L.polyline(coords, { color: "#fff", weight: 11, opacity: 1, lineCap: "round", lineJoin: "round" }).addTo(line.layer);
    line.passedLine = L.polyline([], { color: "#94a3b8", weight: 6, lineCap: "round", lineJoin: "round" }).addTo(line.layer);
    line.aheadLine = L.polyline(coords, { color: line.color, weight: 6, lineCap: "round", lineJoin: "round" }).addTo(line.layer);
    line.trail = [.1, .2, .32, .5].map(o => L.polyline([], { color: line.color, weight: 12, opacity: o, lineCap: "butt", interactive: false }).addTo(line.layer));
    line.hdgShown = null;

    line.arrows = [];
    for (let d = 200; d < line.total - 80; d += 400) {
      const p = pointAt(line, d);
      const m = L.marker(p.ll, {
        interactive: false, keyboard: false,
        icon: L.divIcon({ className: "", iconSize: [14, 14], html: `<div class="dir-arrow" style="transform:rotate(${p.hdg}deg)"></div>` })
      }).addTo(line.layer);
      line.arrows.push({ d, m });
    }

    // Each stop is a tiny "smart stop" sign with a live LED arrival display.
    line.stopMarkers = line.stops.map((s, i) => L.marker([s[2], s[3]], {
        riseOnHover: true,
        icon: L.divIcon({
          className: "sg-icon", iconSize: [220, 120], iconAnchor: [110, 112],
          html: `<div class="sg" style="--c:${line.color};--i:${i}">
            <div class="sg-tag"><span class="sg-tag-ic"></span><span class="sg-tag-tx"><small></small><b>${s[1]}</b></span></div>
            <div class="sg-panel"><i class="sg-strip">${BUS_SVG}<em>${line.id}</em></i><span class="sg-led"></span></div>
            <i class="sg-pole"></i><i class="sg-base"></i>
          </div>`
        })
      })
      .bindTooltip(s[1], { permanent: true, direction: "top", offset: [0, -58], className: "stop-label" })
      .on("click", () => focusStop(line, i, true))
      .addTo(line.layer));

    line.nextRing = L.marker(coords[0], {
      interactive: false, keyboard: false, zIndexOffset: -100,
      icon: L.divIcon({ className: "", iconSize: [60, 60], html: `<div class="next-ring-wrap"><div class="next-ring" style="--c:${line.color}"></div></div>` })
    }).addTo(line.layer);

    line.bus = L.marker(coords[0], {
      pane: "buses",
      icon: L.divIcon({
        className: "", iconSize: [160, 160], iconAnchor: [80, 80],
        html: `<div class="veh" style="--c:${line.color}">
          <div class="veh-ground"></div>
          <div class="veh-rot">${vehSvg(line.color)}</div>
          <div class="veh-callout"><b>${line.id}</b><span class="veh-text"></span><span class="live" title="מיקום בזמן אמת"><i></i><i></i></span></div>
        </div>`
      })
    }).on("click", () => { state.follow = true; syncFollow(); }).addTo(line.layer);
  }

  // Promote a stop sign to "your stop" / "catch it here" (bigger sign + floating tag).
  function paintStopSigns(line) {
    const mi = state.mine[line.id], ci = line.decision ? line.decision.catchIdx : null;
    line.stopMarkers.forEach((m, j) => {
      const el = m.getElement();
      if (!el) return;
      const kind = j === mi ? "mine" : j === ci ? "catch" : "";
      if (el.dataset.kind === kind) return;
      el.dataset.kind = kind;
      el.classList.toggle("is-mine", kind === "mine");
      el.classList.toggle("is-catch", kind === "catch");
      m.setZIndexOffset(kind ? 800 : 0);
      el.querySelector(".sg-tag-ic").innerHTML = kind === "catch" ? CAR_SVG : PERSON_SVG;
      el.querySelector(".sg-tag-tx small").textContent = kind === "catch" ? "תפסו כאן ברכב" : "התחנה שלך";
      const tip = m.getTooltip().getElement();
      if (tip) tip.style.visibility = kind ? "hidden" : "";
    });
  }
  const setMinePin = line => {
    line.stopMarkers.forEach(m => { const el = m.getElement(); if (el) el.dataset.kind = "x"; });
    paintStopSigns(line);
  };

  const visibleLines = () => state.filter === "both" ? Object.values(LINES) : [LINES[state.filter]];

  // ---------- Sheet ----------
  const sheet = document.getElementById("sheet");
  const grab = document.getElementById("sheetGrab");
  const body = document.getElementById("sheetBody");
  const mineCards = document.getElementById("mineCards");
  // Side panel on wide screens and on phones turned sideways, unless the user picked a position.
  const sideMQ = matchMedia("(min-width: 900px), (orientation: landscape) and (max-height: 560px)");
  const root = document.documentElement;
  const isDesktop = () => root.classList.contains("is-side");
  const pref = (k, d) => localStorage.getItem("concept80." + k) || d;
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
    document.documentElement.style.setProperty("--sheet-h", h + "px");
    document.body.classList.toggle("sheet-tall", !isDesktop() && h > window.innerHeight * 0.6);
  }
  function scrollToBus() {
    const chip = visibleLines()[0].busChip, sc = isDesktop() ? sheet : body;
    if (chip) sc.scrollTo({ top: chip.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - sc.clientHeight / 3, behavior: "smooth" });
  }
  function mapPadding() {
    if (isDesktop()) {
      const w = sheet.offsetWidth + 36;
      return root.classList.contains("side-left") ? { tl: [w, 76], br: [60, 30] } : { tl: [60, 76], br: [w, 30] };
    }
    const h = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--sheet-h")) || 200;
    return { tl: [100, 110], br: [100, h + 30] };
  }
  function fitVisible(focus) {
    const b = L.latLngBounds([]);
    if (focus) {
      visibleLines().forEach(l => {
        const s = l.stops[state.mine[l.id]];
        b.extend([s[2], s[3]]);
        b.extend(pointAt(l, busState(l, state.simT).d).ll);
        if (l.decision && l.decision.catchIdx != null) b.extend(stopLL(l.stops[l.decision.catchIdx]));
      });
    } else {
      visibleLines().forEach(l => l.route.coords.forEach(c => b.extend(c)));
    }
    const p = mapPadding();
    map.fitBounds(b, { paddingTopLeft: p.tl, paddingBottomRight: p.br, maxZoom: 16 });
  }

  (function setupDrag() {
    let startY = 0, startH = 0, dragging = false;
    grab.addEventListener("pointerdown", e => {
      if (isDesktop() || e.target.closest("a,button")) return;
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

  function buildSheet() {
    mineCards.innerHTML = "";
    body.innerHTML = "";
    for (const line of visibleLines()) {
      const compact = visibleLines().length > 1;
      const card = document.createElement("div");
      card.className = "hero" + (compact ? " compact" : "");
      card.style.setProperty("--c", line.color);
      card.innerHTML = `
        <div class="hero-top">
          <span class="chip"><i></i><span class="chip-text"></span></span>
          <span class="hero-line">${BUS_SVG}${line.id}</span>
        </div>
        <div class="hero-main">
          <div class="hero-kicker"></div>
          <div class="hero-big"><b></b><span></span></div>
        </div>
        <div class="hero-sub"></div>
        <div class="hero-track"><i></i><span class="hero-track-bus">${BUS_SVG}</span><span class="hero-track-end"></span></div>`;
      if (compact) {
        card.addEventListener("click", () => setFilter(line.id));
      } else {
        card.insertAdjacentHTML("beforeend", `
          <div class="hero-access">
            <span>הזמן שלי עד התחנה</span>
            <span class="stepper"><button data-acc="1" aria-label="עוד דקה">+</button><b></b><button data-acc="-1" aria-label="פחות דקה">−</button></span>
          </div>
          <div class="hero-actions">
            <a class="btn btn-primary" target="_blank" rel="noopener noreferrer" data-waze></a>
            <button class="btn" data-show>הצג במפה</button>
          </div>`);
        card.querySelectorAll("[data-acc]").forEach(b => b.addEventListener("click", () => {
          state.access = Math.max(1, Math.min(20, state.access + +b.dataset.acc));
          localStorage.setItem("concept80.access", state.access);
          renderSlow();
        }));
        card.querySelector("[data-show]").addEventListener("click", () => {
          const d = line.decision;
          focusStop(line, d && d.catchIdx != null ? d.catchIdx : state.mine[line.id], false);
        });
      }
      mineCards.appendChild(card);
      line.card = card;

      const head = document.createElement("div");
      head.className = "tl-head";
      head.innerHTML = `<span style="color:${line.color}">קו ${line.id}</span><small>${line.stops.length} תחנות · לחצו ★ לבחירת התחנה שלכם</small>`;
      const wrap = document.createElement("div");
      wrap.className = "tl-wrap";
      wrap.style.setProperty("--c", line.color);
      const ul = document.createElement("ul");
      ul.className = "tl";
      const toggle = document.createElement("li");
      toggle.className = "tl-toggle";
      toggle.addEventListener("click", () => { state.showPassed = !state.showPassed; renderSlow(); });
      ul.appendChild(toggle);
      line.passedToggle = toggle;
      line.rows = line.stops.map((s, i) => {
        const li = document.createElement("li");
        li.className = "tl-row";
        li.innerHTML = `<span class="tl-dot"></span>
          <div><div class="tl-name">${s[1]}</div><div class="tl-sub">תחנה ${s[0]}</div></div>
          <div class="tl-eta"></div>
          <button class="tl-star" aria-label="קבע כתחנה שלי">★</button>`;
        li.addEventListener("click", () => focusStop(line, i, false));
        li.querySelector(".tl-star").addEventListener("click", e => { e.stopPropagation(); setMine(line, i); });
        ul.appendChild(li);
        return li;
      });
      const busChip = document.createElement("div");
      busChip.className = "tl-bus";
      busChip.innerHTML = vehSvg(line.color);
      wrap.append(ul, busChip);
      line.busChip = busChip;
      body.append(head, wrap);
    }
    requestAnimationFrame(() => applySheet());
  }

  function setMine(line, i) {
    state.mine[line.id] = i;
    state.lastTone[line.id] = null;
    localStorage.setItem("concept80.mine", JSON.stringify(state.mine));
    setMinePin(line);
    buildSheet();
    renderSlow();
  }

  function focusStop(line, i, fromMap) {
    const s = line.stops[i];
    state.follow = false; syncFollow();
    const p = mapPadding();
    map.flyTo([s[2], s[3]], Math.max(map.getZoom(), 16.5), { duration: .6 });
    map.once("moveend", () => map.panBy([(p.tl[0] - p.br[0]) / 2, (p.br[1] - p.tl[1]) / 2], { animate: true }));
    const row = line.rows && line.rows[i];
    if (row) {
      row.classList.remove("flash"); void row.offsetWidth; row.classList.add("flash");
      if (fromMap) {
        if (!isDesktop() && snap === 0) { snap = 1; applySheet(); }
        row.scrollIntoView({ block: "center", behavior: "smooth" });
      }
    }
  }

  // ---------- Rendering ----------
  function renderSlow() {
    for (const line of Object.values(LINES)) {
      const bs = busState(line, state.simT);
      const seg = pointAt(line, bs.d);
      line.passedLine.setLatLngs(line.route.coords.slice(0, seg.seg + 1).concat([seg.ll]));
      line.aheadLine.setLatLngs([seg.ll].concat(line.route.coords.slice(seg.seg + 1)));
      line.arrows.forEach(a => a.m.setOpacity(a.d > bs.d ? 1 : 0));
      line.trail.forEach((t, k) => t.setLatLngs(bs.phase === "moving" ? sliceRoute(line, bs.d - 60 * (4 - k), bs.d - 60 * (3 - k)) : []));
      line.stopMarkers.forEach((m, i) => {
        const el = m.getElement();
        if (!el) return;
        const gone = i <= bs.lastIdx && bs.phase !== "waiting" && !(bs.phase === "stop" && i === bs.atIdx);
        const here = bs.phase === "stop" && i === bs.atIdx;
        const eta = etaSec(line, i, bs);
        el.classList.toggle("gone", gone);
        el.classList.toggle("next", i === bs.nextIdx && bs.phase !== "done");
        el.classList.toggle("here", here);
        el.classList.toggle("soon", !gone && !here && eta < 45);
        const led = gone ? "" : here ? "●●●" : eta < 45 ? "מגיע" : mins(eta) + "′";
        const ledEl = el.querySelector(".sg-led");
        if (ledEl.textContent !== led) ledEl.textContent = led;
      });
      if (bs.nextIdx < line.stops.length) {
        line.nextRing.setLatLng(stopLL(line.stops[bs.nextIdx])).setOpacity(1);
      } else {
        line.nextRing.setOpacity(0);
      }
      line.calloutText = vehCallout(line, bs);
      if (!line.rows) continue;

      const mineIdx = state.mine[line.id];
      const isPassed = i => bs.phase === "done" || i < bs.nextIdx && !(bs.phase === "stop" && i === bs.atIdx);
      const passedCount = line.rows.filter((_, i) => isPassed(i)).length;
      line.rows.forEach((row, i) => {
        const passed = isPassed(i);
        row.classList.toggle("passed", passed);
        row.classList.toggle("collapsed", passed && !state.showPassed && i < passedCount - 1 && i !== mineIdx);
        row.classList.toggle("mine", i === mineIdx);
        row.classList.toggle("next", i === bs.nextIdx && bs.phase !== "done");
        row.classList.toggle("here", bs.phase === "stop" && i === bs.atIdx);
        const eta = etaSec(line, i, bs);
        row.querySelector(".tl-eta").innerHTML = passed ? "✓"
          : bs.phase === "stop" && i === bs.atIdx ? `<span class="rt"><i></i><i></i></span>כאן`
          : `<span class="rt"><i></i><i></i></span>${fmtEta(eta)}<small>${fmtClock(line.t0 + line.arr[i])}</small>`;
      });
      line.passedToggle.hidden = passedCount < 2;
      line.passedToggle.textContent = state.showPassed ? "הסתר תחנות שעברו" : passedCount === 2 ? "תחנה אחת שעברה" : `${passedCount - 1} תחנות שעברו`;

      // Vehicle on the trip line, interpolated between stop rows.
      const rowMid = i => line.rows[i].offsetTop + line.rows[i].offsetHeight / 2 - 18;
      let top;
      if (bs.phase === "waiting") top = rowMid(0);
      else if (bs.phase === "done") top = rowMid(line.rows.length - 1);
      else if (bs.phase === "stop") top = rowMid(bs.atIdx);
      else top = rowMid(bs.lastIdx) + (rowMid(bs.nextIdx) - rowMid(bs.lastIdx)) * bs.frac;
      line.busChip.style.top = top + "px";

      const d = decide(line, bs);
      line.decision = d;
      line.rows.forEach((row, i) => row.classList.toggle("catch", i === d.catchIdx));
      paintStopSigns(line);
      renderHero(line, bs, d);

      if (state.lastTone[line.id] && state.lastTone[line.id] !== d.tone && visibleLines().includes(line)) {
        const s = line.stops[mineIdx];
        if (d.tone === "go" && d.eta > 0) toast(`זמן לצאת! קו ${line.id} מגיע ל${s[1]} בעוד ${mins(d.eta)} דק׳`, "go");
        if (d.tone === "catch") toast(`סעו ל${line.stops[d.catchIdx][1]} — תגיעו ${mins(d.margin)} דק׳ לפני קו ${line.id}`, "catch");
      }
      state.lastTone[line.id] = d.tone;
    }
    document.getElementById("clockTime").textContent = fmtClock(state.simT);
  }

  function renderHero(line, bs, d) {
    const card = line.card, mi = state.mine[line.id], s = line.stops[mi];
    const q = sel => card.querySelector(sel);
    card.className = card.className.replace(/\btone-\w+/g, "").trim() + " tone-" + d.tone;
    q(".chip-text").textContent = d.chip;
    const stopsAway = mi - bs.lastIdx;
    const away = stopsAway === 1 ? "תחנה אחת לפניך" : `${stopsAway} תחנות לפניך`;
    let kicker, big, unit, sub, target = s;
    if (d.tone === "ok" || d.tone === "prep") {
      kicker = "צאו מהבית בעוד";
      big = mins(d.leave); unit = "דק׳";
      sub = `קו ${line.id} יגיע ל<b>${s[1]}</b> ב-${fmtClock(line.t0 + line.arr[mi])} · ${bs.phase === "waiting" ? "עוד לא יצא" : away}`;
    } else if (d.tone === "go") {
      kicker = d.eta > 0 ? "האוטובוס מגיע בעוד" : "עלו לאוטובוס";
      big = d.eta > 0 ? mins(d.eta) : "כאן"; unit = d.eta > 0 ? "דק׳" : "";
      sub = d.eta > 0 ? `צאו עכשיו כדי להספיק ל<b>${s[1]}</b>` : `האוטובוס עומד ב<b>${s[1]}</b>`;
    } else if (d.tone === "catch") {
      target = line.stops[d.catchIdx];
      kicker = "סעו ברכב לתחנה";
      big = target[1]; unit = "";
      sub = `תגיעו <b>${mins(d.margin)} דק׳ לפני</b> האוטובוס · נסיעה של כ-${mins(d.drive)} דק׳`;
    } else {
      kicker = "האוטובוס הבא יוצא ב-";
      big = fmtClock(d.next); unit = "";
      sub = `כבר אי אפשר לתפוס את קו ${line.id} הנוכחי`;
    }
    q(".hero-kicker").textContent = kicker;
    q(".hero-big b").textContent = big;
    q(".hero-big span").textContent = unit;
    q(".hero-big").classList.toggle("is-text", typeof big === "string" && !/^\d/.test(big));
    q(".hero-sub").innerHTML = sub;

    const showTrack = d.tone !== "catch" && d.tone !== "gone";
    q(".hero-track").hidden = !showTrack;
    if (showTrack) {
      const p = Math.max(0, Math.min(1, bs.d / (line.stopD[mi] || 1)));
      q(".hero-track i").style.width = p * 100 + "%";
      q(".hero-track-bus").style.insetInlineStart = `calc(${p * 100}% - 12px)`;
    }

    const waze = q("[data-waze]");
    if (waze) {
      waze.href = `https://waze.com/ul?ll=${target[2]},${target[3]}&navigate=yes`;
      waze.textContent = d.tone === "catch" ? "נווט לתחנה החלופית" : "נווט לתחנה ב-Waze";
      q(".stepper b").textContent = state.access + " דק׳";
    }
  }

  function vehCallout(line, bs) {
    const mi = state.mine[line.id];
    if (bs.phase === "waiting") return `יוצא ב-${fmtClock(line.t0)}`;
    if (bs.phase === "done") return "סיים מסלול";
    if (bs.phase === "stop" && bs.atIdx === mi) return "בתחנה שלך";
    if (bs.lastIdx < mi) return `${mins(etaSec(line, mi, bs))} דק׳ אליך`;
    return bs.phase === "stop" ? "עוצר בתחנה" : `הבאה: ${line.stops[bs.nextIdx][1]}`;
  }

  function renderFast() {
    for (const line of visibleLines()) {
      const bs = busState(line, state.simT);
      const p = pointAt(line, bs.d);
      line.bus.setLatLng(p.ll);
      const target = headingAt(line, bs.d);
      if (line.hdgShown == null) line.hdgShown = target;
      line.hdgShown += (((target - line.hdgShown + 540) % 360) - 180) * 0.12;
      const el = line.bus.getElement();
      if (el) {
        const veh = el.firstElementChild;
        veh.querySelector(".veh-rot").style.transform = `rotate(${line.hdgShown}deg)`;
        veh.classList.toggle("is-stopped", bs.phase !== "moving");
        const txt = veh.querySelector(".veh-text");
        if (txt.textContent !== line.calloutText) txt.textContent = line.calloutText;
      }
    }
    if (state.follow) {
      const l = visibleLines()[0];
      const target = map.latLngToContainerPoint(l.bus.getLatLng());
      const p = mapPadding();
      const size = map.getSize();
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
    if (navigator.vibrate) navigator.vibrate([120, 60, 120]);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 5000);
  }

  function setFilter(f) {
    state.filter = f;
    document.querySelectorAll(".seg-btn").forEach(b => b.classList.toggle("is-on", b.dataset.filter === f));
    Object.values(LINES).forEach(l => { map.removeLayer(l.layer); l.rows = null; });
    visibleLines().forEach(l => { l.layer.addTo(map); setMinePin(l); });
    buildSheet();
    renderSlow();
    requestAnimationFrame(() => fitVisible(true));
  }
  document.querySelectorAll(".seg-btn").forEach(b => b.addEventListener("click", () => setFilter(b.dataset.filter)));

  document.getElementById("clock").addEventListener("click", () => {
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
    localStorage.setItem("concept80." + key, b.dataset.val);
    syncViewPop();
    if (key === "layout") relayout(); else { applyDensity(); setTimeout(relayout, 200); }
  });
  document.addEventListener("click", () => { if (!viewPop.hidden) { viewPop.hidden = true; btnView.setAttribute("aria-expanded", "false"); } });

  // ---------- Loop ----------
  let last = performance.now(), slowAcc = 0;
  function tick(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    state.simT += dt * SPEEDS[state.speedIdx];
    const end = Math.max(...Object.values(LINES).map(l => l.t0 + l.dep[l.dep.length - 1])) + 60;
    if (state.simT > end) { state.simT = SIM_START; state.alerted = {}; }
    renderFast();
    slowAcc += dt;
    if (slowAcc > 0.25) { slowAcc = 0; renderSlow(); }
    requestAnimationFrame(tick);
  }

  updateLabels();
  setFilter("both");
  requestAnimationFrame(tick);
})();
