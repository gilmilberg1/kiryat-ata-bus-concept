// Refreshes the departure times in data.js for every day of the week, from the Ministry of Transport GTFS
// (as published by the Open Bus Stride API). Stops, shapes and line_refs stay as they are.
//
//   node tools/update-timetable.js            (writes data.js in place)
//
// For each line/direction it reads the planned rides of the last 14 days, groups them by the local
// (Israel) calendar day they start on, and keeps, for each weekday, the date with the most rides, so a
// holiday in one of the two weeks doesn't empty that weekday. Result per direction:
//   days: [sun, mon, tue, wed, thu, fri, sat]  (seconds since local midnight, sorted)
//   departures: the Sunday–Thursday list (fallback for old app versions)
const fs = require("fs");
const path = require("path");

const STRIDE = "https://open-bus-stride-api.hasadna.org.il";
const FILE = path.join(__dirname, "..", "data.js");

const ilParts = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Jerusalem", hour12: false, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", weekday: "short",
});
function local(iso) {
  const p = Object.fromEntries(ilParts.formatToParts(new Date(iso)).map(x => [x.type, x.value]));
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    dow: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday),
    sec: (+p.hour % 24) * 3600 + +p.minute * 60 + +p.second,
  };
}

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

async function daysFor(lineRef) {
  const today = new Date();
  const from = new Date(today - 15 * 864e5).toISOString().slice(0, 10);
  const to = new Date(today - 1 * 864e5).toISOString().slice(0, 10);
  const rows = await getJson(`${STRIDE}/gtfs_rides/list?gtfs_route__line_refs=${lineRef}` +
    `&gtfs_route__date_from=${from}&gtfs_route__date_to=${to}&limit=5000`);
  const byDate = new Map(); // local date -> { dow, set of seconds }
  for (const r of rows) {
    if (!r.start_time) continue;
    const l = local(r.start_time);
    if (!byDate.has(l.date)) byDate.set(l.date, { dow: l.dow, secs: new Set() });
    byDate.get(l.date).secs.add(l.sec);
  }
  // Every date in range counts, even one without rides (e.g. Saturday daytime has none).
  const best = Array.from({ length: 7 }, () => null);
  for (const [, v] of byDate) if (!best[v.dow] || v.secs.size > best[v.dow].size) best[v.dow] = v.secs;
  return best.map(s => s ? [...s].sort((a, b) => a - b) : []);
}

(async () => {
  const src = fs.readFileSync(FILE, "utf8");
  const json = src.slice(src.indexOf("{"), src.lastIndexOf("}") + 1);
  const data = JSON.parse(json);
  const dirs = data.lines.flatMap(l => Object.entries(l.dirs).map(([k, d]) => ({ id: `${l.id} ${k}`, d })));
  let failed = 0;
  // A few at a time: Stride can be slow.
  for (let i = 0; i < dirs.length; i += 4) {
    await Promise.all(dirs.slice(i, i + 4).map(async ({ id, d }) => {
      try {
        // Lines cut to our area start before their first stop here: shift by that lead (seconds).
        const days = (await daysFor(d.line_ref)).map(x => x.map(v => (v + (d.lead || 0)) % 86400).sort((a, b) => a - b));
        if (!days.some(x => x.length)) throw new Error("no rides found");
        d.days = days;
        const weekday = [0, 1, 2, 3, 4].map(k => days[k]).sort((a, b) => b.length - a.length)[0];
        if (weekday.length) d.departures = weekday;
        console.log(id.padEnd(9), d.line_ref, days.map(x => x.length).join("/"));
      } catch (e) {
        failed++;
        console.log(id.padEnd(9), d.line_ref, "FAILED:", e.message, "(kept old times)");
      }
    }));
  }
  const now = new Date();
  data.generated = now.toISOString().slice(0, 19);
  data.date = now.toISOString().slice(0, 10);
  fs.writeFileSync(FILE, "window.KA_DATA = " + JSON.stringify(data) + ";\n");
  console.log(failed ? `done with ${failed} failures` : "done");
  if (failed === dirs.length) process.exit(1);
})();
