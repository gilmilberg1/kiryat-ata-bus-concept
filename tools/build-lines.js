// Adds to data.js every bus line that stops in Kiryat Ata (from the Ministry of Transport GTFS, via the Open Bus
// Stride API), so the app can answer "how do I get to ...?" with any line, not only the hand-made ones.
//
//   node tools/build-lines.js          (then: node tools/update-timetable.js, for the departure times)
//
// For each line_ref that has a ride through a Kiryat Ata stop on a recent weekday, it takes one typical ride and
// keeps its stops inside the Haifa-bay area (BOX): stop code, name, position, seconds from the first kept stop,
// distance between stops (legs) and a shape drawn through the stops. Lines already in data.js (by line_ref or by
// number) keep their hand-made routes. Per line number, one line_ref per direction (the one with most rides).
const fs = require("fs");
const path = require("path");

const STRIDE = "https://open-bus-stride-api.hasadna.org.il";
const FILE = path.join(__dirname, "..", "data.js");
const CITY = "קרית אתא";
const BOX = { s: 32.745, n: 32.875, w: 34.975, e: 35.175 }; // Haifa, the Krayot, Kiryat Ata, Nesher
const COLORS = ["#7c3aed", "#ca8a04", "#db2777", "#4f46e5", "#65a30d", "#0284c7", "#b45309", "#9333ea", "#0f766e", "#dc2626"];
const colorFor = name => { let h = 0; for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return COLORS[h % COLORS.length]; };
const inBox = (lat, lon) => lat > BOX.s && lat < BOX.n && lon > BOX.w && lon < BOX.e;

async function getJson(url, tries = 4) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error("HTTP " + res.status);
      return await res.json();
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise(r => setTimeout(r, 3000 * i));
    }
  }
}
const ilSec = iso => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jerusalem", hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" })
    .formatToParts(new Date(iso)).map(x => [x.type, x.value]));
  return (+p.hour % 24) * 3600 + +p.minute * 60 + +p.second;
};
// A recent Sunday-Thursday (Stride has the planned rides of past days).
function weekday() {
  const d = new Date(Date.now() - 2 * 864e5);
  while ([5, 6].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

(async () => {
  const src = fs.readFileSync(FILE, "utf8");
  const data = JSON.parse(src.slice(src.indexOf("{"), src.lastIndexOf("}") + 1));
  const day = weekday();
  console.log("weekday used:", day);

  // 1. Every ride passing a Kiryat Ata stop that day, hour by hour (UTC 02:00-22:00 = local 04:00-24:00).
  const refs = new Map(); // line_ref -> { route fields, rides: Map(ride id -> start) }
  for (let h = 2; h < 22; h++) {
    const from = `${day}T${String(h).padStart(2, "0")}:00:00Z`, to = `${day}T${String(h).padStart(2, "0")}:59:59Z`;
    for (let off = 0; ; off += 5000) {
      const rows = await getJson(`${STRIDE}/gtfs_ride_stops/list?gtfs_stop__city=${encodeURIComponent(CITY)}&gtfs_stop__date_from=${day}&gtfs_stop__date_to=${day}` +
        `&arrival_time_from=${from}&arrival_time_to=${to}&limit=5000&offset=${off}`);
      for (const r of rows) {
        const k = r.gtfs_route__line_ref;
        if (!refs.has(k)) refs.set(k, { ref: k, name: r.gtfs_route__route_short_name, long: r.gtfs_route__route_long_name, dirn: r.gtfs_route__route_direction, agency: r.gtfs_route__agency_name, rides: new Map() });
        refs.get(k).rides.set(r.gtfs_ride_id, r.gtfs_ride__start_time);
      }
      if (rows.length < 5000) break;
    }
    process.stdout.write(".");
  }
  console.log("\nline_refs through Kiryat Ata:", refs.size);

  // 2. Per line number + direction: the line_ref with most rides. Skip lines we already have.
  const have = new Set(data.lines.flatMap(l => Object.values(l.dirs).map(d => d.line_ref)));
  const haveNames = new Set(data.lines.map(l => l.id));
  const pick = new Map(); // "name|direction" -> ref info
  for (const r of refs.values()) {
    if (have.has(r.ref) || haveNames.has(r.name)) continue;
    const k = `${r.name}|${r.dirn}`, o = pick.get(k);
    if (!o || r.rides.size > o.rides.size) pick.set(k, r);
  }

  // 3. One typical ride per line_ref (the one nearest midday): its stops inside BOX.
  const byName = new Map();
  for (const r of pick.values()) {
    const rides = [...r.rides.entries()].sort((a, b) => Math.abs(ilSec(a[1]) - 43200) - Math.abs(ilSec(b[1]) - 43200));
    const rs = (await getJson(`${STRIDE}/gtfs_ride_stops/list?gtfs_ride_ids=${rides[0][0]}&limit=500`)).sort((a, b) => a.stop_sequence - b.stop_sequence);
    let a = rs.findIndex(x => inBox(x.gtfs_stop__lat, x.gtfs_stop__lon)), b = rs.length - 1;
    while (b > a && !inBox(rs[b].gtfs_stop__lat, rs[b].gtfs_stop__lon)) b--;
    const keep = a < 0 ? [] : rs.slice(a, b + 1).filter(x => inBox(x.gtfs_stop__lat, x.gtfs_stop__lon));
    if (keep.length < 2) continue;
    const t0 = Date.parse(keep[0].arrival_time);
    const stops = keep.map(x => [x.gtfs_stop__code, x.gtfs_stop__name, x.gtfs_stop__lat, x.gtfs_stop__lon, Math.round((Date.parse(x.arrival_time) - t0) / 1000), x.gtfs_stop__city || ""]);
    const legs = keep.slice(1).map((x, i) => Math.max(1, (x.shape_dist_traveled || 0) - (keep[i].shape_dist_traveled || 0)));
    const ends = (r.long || "").split("<->");
    const dir = {
      line_ref: r.ref, from: keep[0].gtfs_stop__name, to: (ends[1] || keep[keep.length - 1].gtfs_stop__name).replace(/-\d+[א-ת]?#?$|#$/, "").trim(),
      stops, legs, shape: stops.map(s => [s[2], s[3]]), departures: [], days: [[], [], [], [], [], [], []], auto: true,
      lead: Math.round((t0 - Date.parse(rs[0].arrival_time)) / 1000), // the ride starts this long before our first stop
    };
    if (!byName.has(r.name)) byName.set(r.name, { id: r.name, color: colorFor(r.name), agency: r.agency, auto: true, dirs: {} });
    const line = byName.get(r.name);
    line.dirs[line.dirs.to ? "back" : "to"] = dir;
    console.log(r.name.padEnd(5), r.ref, r.agency, stops.length, "stops", dir.from, "→", dir.to);
  }
  const added = [...byName.values()].filter(l => Object.keys(l.dirs).length);
  data.lines = data.lines.filter(l => !l.auto).concat(added.sort((x, y) => (parseInt(x.id, 10) || 999) - (parseInt(y.id, 10) || 999)));
  fs.writeFileSync(FILE, "window.KA_DATA = " + JSON.stringify(data) + ";\n");
  console.log(`added ${added.length} lines (${added.reduce((s, l) => s + Object.keys(l.dirs).length, 0)} directions)`);
})();
