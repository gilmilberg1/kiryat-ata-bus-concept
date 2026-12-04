// Cloudflare Worker: a small CORS relay in front of curlbus.app (live Ministry of Transport SIRI data).
// curlbus.app does not send CORS headers, so a browser page cannot call it directly; this Worker can.
//
//   GET https://<your-worker>.workers.dev/?stops=41650,47329
//   -> { "at": "...", "visits": [ { stop, line, line_name, dest, trip, vehicle, departed, eta, fix, lat, lon }, ... ], "errors": [...] }
//
// All missing stops are fetched in one curlbus request; each stop is then cached for 5 seconds at Cloudflare,
// (the Ministry's data only changes about every 30 s anyway). curlbus.app limits how often it may be asked
// (HTTP 429): then we wait a little before asking again, and meanwhile serve the last good answer (up to 3 minutes old).

const UPSTREAM = "https://curlbus.app/";
const MAX_STOPS = 8;
const CACHE_S = 5;       // fresh answer per stop (one batched upstream call, so this stays well under the rate limit)
const LAST_S = 180;      // last good answer, used while curlbus refuses
const BACKOFF_S = 20;    // after a refusal, don't ask curlbus again for this long

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Max-Age": "86400",
};

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
});

const cacheRes = (body, s) => new Response(body, { headers: { "Content-Type": "application/json", "Cache-Control": `max-age=${s}` } });
const keyOf = (kind, stop) => new Request(`https://relay.cache/${kind}/${stop}`);

// All stops that aren't cached are fetched from curlbus in ONE request ("/41650+47329+..."), which keeps us far below
// its rate limit. Each stop's part of the answer is cached on its own.
async function loadStops(stops, ctx) {
  const cache = caches.default, raw = {}, stale = [], errors = [];
  const missing = [];
  for (const s of stops) { const r = await cache.match(keyOf("stop", s)); if (r) raw[s] = await r.json(); else missing.push(s); }
  if (missing.length) {
    let failed = null;
    if (await cache.match(keyOf("backoff", "all"))) failed = "curlbus busy (waiting)";
    else {
      try {
        const up = await fetch(UPSTREAM + missing.join("+"), { headers: { Accept: "application/json", "User-Agent": "kiryat-ata-bus relay" } });
        if (up.ok) {
          const data = await up.json(), puts = [];
          for (const s of missing) {
            const part = JSON.stringify((data.visits && data.visits[s]) || []);
            raw[s] = JSON.parse(part);
            puts.push(cache.put(keyOf("stop", s), cacheRes(part, CACHE_S)), cache.put(keyOf("last", s), cacheRes(part, LAST_S)));
          }
          ctx.waitUntil(Promise.all(puts));
        } else {
          failed = `HTTP ${up.status}`;
          if (up.status === 429) ctx.waitUntil(cache.put(keyOf("backoff", "all"), cacheRes("1", BACKOFF_S)));
        }
      } catch (e) { failed = String(e && e.message || e); }
    }
    if (failed) for (const s of missing) {
      const r = await cache.match(keyOf("last", s));
      if (r) { raw[s] = await r.json(); stale.push(s); } else errors.push(`${s}: ${failed}`);
    }
  }
  return { raw, stale, errors };
}

function toVisits(stop, list) {
  return (list || []).map(v => ({
    stop,
    line: v.line_id,
    line_name: v.line_name,
    dest: (((v.static_info || {}).route || {}).destination || {}).name ? v.static_info.route.destination.name.HE : null,
    operator: v.operator_id,
    trip: v.trip_id,
    vehicle: v.vehicle_ref,
    departed: v.departed,
    eta: v.eta,
    fix: v.timestamp,
    lat: v.location ? Number(v.location.lat) : null,
    lon: v.location ? Number(v.location.lon) : null,
  }));
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });
    if (request.method !== "GET") return json({ error: "GET only" }, 405);

    const url = new URL(request.url);
    const stops = [...new Set((url.searchParams.get("stops") || "").split(",").map(s => s.trim()).filter(Boolean))];
    if (!stops.length) return json({ ok: true, usage: "?stops=41650,47329" });
    if (stops.length > MAX_STOPS || !stops.every(s => /^\d{1,6}$/.test(s))) return json({ error: "stops must be up to 8 numeric stop codes" }, 400);

    const { raw, stale, errors } = await loadStops(stops, ctx);
    const visits = stops.flatMap(s => raw[s] ? toVisits(s, raw[s]) : []);
    return json({ at: new Date().toISOString(), visits, errors, stale }, Object.keys(raw).length || !errors.length ? 200 : 502);
  },
};
