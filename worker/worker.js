// Cloudflare Worker: a small CORS relay in front of curlbus.app (live Ministry of Transport SIRI data).
// curlbus.app does not send CORS headers, so a browser page cannot call it directly; this Worker can.
//
//   GET https://<your-worker>.workers.dev/?stops=41650,47329
//   -> { "at": "...", "visits": [ { stop, line, line_name, dest, trip, vehicle, departed, eta, fix, lat, lon }, ... ], "errors": [...] }
//
// Each stop's answer is cached for 15 seconds at Cloudflare, so many phones share one upstream request
// (the Ministry's data only changes about every 30 s anyway). curlbus.app limits how often it may be asked
// (HTTP 429): then we wait a little before asking again, and meanwhile serve the last good answer (up to 5 minutes old).

const UPSTREAM = "https://curlbus.app/";
const MAX_STOPS = 8;
const CACHE_S = 15;      // fresh answer per stop
const LAST_S = 300;      // last good answer, used while curlbus refuses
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
async function fetchStop(stop, ctx) {
  const cache = caches.default;
  const key = new Request(`https://relay.cache/stop/${stop}`);
  const lastKey = new Request(`https://relay.cache/last/${stop}`);
  const offKey = new Request("https://relay.cache/backoff");
  let res = await cache.match(key);
  if (!res) {
    let failed = null;
    if (await cache.match(offKey)) failed = "curlbus busy (waiting)";
    else {
      try {
        const up = await fetch(UPSTREAM + stop, { headers: { Accept: "application/json", "User-Agent": "kiryat-ata-bus relay" } });
        if (up.ok) {
          const body = await up.text();
          res = cacheRes(body, CACHE_S);
          ctx.waitUntil(Promise.all([cache.put(key, res.clone()), cache.put(lastKey, cacheRes(body, LAST_S))]));
        } else {
          failed = `HTTP ${up.status}`;
          if (up.status === 429) ctx.waitUntil(cache.put(offKey, cacheRes("1", BACKOFF_S)));
        }
      } catch (e) { failed = String(e && e.message || e); }
    }
    if (!res) {
      res = await cache.match(lastKey);
      if (!res) throw new Error(`stop ${stop}: ${failed}`);
    }
  }
  const data = await res.json();
  const out = [];
  for (const v of (data.visits && data.visits[stop]) || []) {
    out.push({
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
    });
  }
  return out;
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });
    if (request.method !== "GET") return json({ error: "GET only" }, 405);

    const url = new URL(request.url);
    const stops = [...new Set((url.searchParams.get("stops") || "").split(",").map(s => s.trim()).filter(Boolean))];
    if (!stops.length) return json({ ok: true, usage: "?stops=41650,47329" });
    if (stops.length > MAX_STOPS || !stops.every(s => /^\d{1,6}$/.test(s))) return json({ error: "stops must be up to 8 numeric stop codes" }, 400);

    const results = await Promise.allSettled(stops.map(s => fetchStop(s, ctx)));
    const visits = [], errors = [];
    results.forEach((r, i) => r.status === "fulfilled" ? visits.push(...r.value) : errors.push(`${stops[i]}: ${r.reason && r.reason.message}`));
    return json({ at: new Date().toISOString(), visits, errors }, visits.length || !errors.length ? 200 : 502);
  },
};
