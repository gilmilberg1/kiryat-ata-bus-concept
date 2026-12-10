#!/usr/bin/env python3
"""Direct SIRI staging collector, compatible with the existing stop relay.

The default mode is offline. Only an explicitly authorized configuration
may contact the ministry. The HTTP API listens on loopback and never polls
upstream in response to a client request.
"""
import json
import math
import os
import re
import threading
import time
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode, urlsplit, parse_qs
from urllib.request import Request, build_opener, HTTPRedirectHandler

ROOT = Path(__file__).resolve().parents[2]
FRESH = 45
SNAPSHOT_FRESH = 75
EXPIRE = 180
POLL = 35
MAX_BYTES = 128 * 1024 * 1024
STOP_CODE = re.compile(r"^\d{1,6}$")


def epoch(value):
    """Parse timezone-aware timestamps only."""
    try:
        d = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return d.timestamp() if d.tzinfo is not None else None
    except (ValueError, TypeError, OverflowError):
        return None


def stamp(t):
    """Format an actual timestamp in UTC."""
    return datetime.fromtimestamp(t, timezone.utc).isoformat()


def scalar(v):
    """Unwrap SIRI scalar encodings without guessing missing identifiers."""
    if isinstance(v, dict):
        return scalar(v.get("value", v.get("Value")))
    if isinstance(v, list):
        return scalar(v[0]) if v else None
    return str(v) if isinstance(v, (str, int, float)) and not isinstance(v, bool) else None


def array(v):
    """Accept singleton objects and lists."""
    if v is None:
        return []
    if isinstance(v, list):
        return v
    if isinstance(v, dict):
        return [v]
    raise ValueError("invalid array")


def number(v):
    """Reject non-finite and missing coordinates."""
    try:
        n = float(scalar(v))
        return n if math.isfinite(n) else None
    except (TypeError, ValueError):
        return None


def load_routes(path):
    """Use the app's GTFS-derived internal route IDs, not printed line numbers."""
    src = Path(path).read_text(encoding="utf-8")
    data = json.loads(src[src.index("{"):src.rindex("}") + 1])
    routes = {}
    for line in data["lines"]:
        for direction in line["dirs"].values():
            ref = scalar(direction.get("line_ref"))
            if ref:
                item = {"line_name": str(line["id"]), "dest": direction.get("to")}
                if ref in routes and routes[ref] != item:
                    raise ValueError("ambiguous route mapping")
                routes[ref] = item
    if not routes:
        raise ValueError("empty route mapping")
    return routes


def decode(payload):
    """Decode a full active-trips response; reject explicit upstream errors."""
    service = payload["Siri"]["ServiceDelivery"]
    deliveries = array(service["StopMonitoringDelivery"])
    if not deliveries:
        raise ValueError("missing delivery")
    rows = {}
    for delivery in deliveries:
        if delivery.get("ErrorCondition") or str(delivery.get("Status", True)).lower() == "false":
            raise ValueError("SIRI rejected request")
        for visit in array(delivery.get("MonitoredStopVisit")):
            j = visit.get("MonitoredVehicleJourney") or {}
            frame = j.get("FramedVehicleJourneyRef") or {}
            line = scalar(j.get("LineRef"))
            trip = scalar(frame.get("DatedVehicleJourneyRef"))
            day = scalar(frame.get("DataFrameRef"))
            vehicle = scalar(j.get("VehicleRef"))
            if not line or not trip or not day:
                continue
            fix = scalar(visit.get("RecordedAtTime"))
            loc = j.get("VehicleLocation") or {}
            lat, lon = number(loc.get("Latitude")), number(loc.get("Longitude"))
            if (lat is None or lon is None or not (-90 <= lat <= 90 and -180 <= lon <= 180)
                    or (lat == 0 and lon == 0) or epoch(fix) is None):
                lat = lon = None
            key = (line, day, trip, vehicle)
            row = dict(line=line, trip=day + ":" + trip, vehicle=vehicle,
                       operator=scalar(j.get("OperatorRef")), departed=scalar(j.get("OriginAimedDepartureTime")),
                       fix=fix, lat=lat, lon=lon, bearing=number(j.get("Bearing")),
                       velocity=number(j.get("Velocity")), calls={})
            previous = rows.get(key)
            if previous:
                row["calls"].update(previous["calls"])
                if (epoch(previous["fix"]) or 0) > (epoch(fix) or 0):
                    row = dict(previous, calls=row["calls"])
            calls = []
            for onward in array(j.get("OnwardCalls")):
                calls.extend(array(onward.get("OnwardCall")))
            # Some responses also contain a monitored call; only accept a real ETA.
            calls.extend(array(j.get("MonitoredCall")))
            for call in calls:
                stop = scalar(call.get("StopPointRef"))
                eta = scalar(call.get("ExpectedArrivalTime"))
                if stop and STOP_CODE.fullmatch(stop) and epoch(eta) is not None:
                    old = row["calls"].get(stop)
                    if old is None or (epoch(fix) or 0) >= old[1]:
                        row["calls"][stop] = (eta, epoch(fix) or 0)
            rows[key] = row
    return list(rows.values())


class NoRedirect(HTTPRedirectHandler):
    """Do not forward a query-string credential to another host."""
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class UpstreamError(Exception):
    """Sanitized upstream failure and a minimum retry delay."""
    def __init__(self, label, retry=0):
        super().__init__(label)
        self.retry = retry


def retry_delay(value):
    """Accept both numeric and HTTP-date Retry-After headers."""
    try:
        return max(0, int(value))
    except (ValueError, TypeError):
        try:
            return max(0, parsedate_to_datetime(value).timestamp() - time.time())
        except (ValueError, TypeError, OverflowError):
            return 0


def request_snapshot(endpoint, key):
    """Make one request only; never log the endpoint or key."""
    query = urlencode({"Key": key, "MonitoringRef": "AllActiveTripsFilter", "StopVisitDetailLevel": "calls"})
    req = Request(endpoint + "?" + query, headers={"Accept": "application/json", "User-Agent": "ka-siri-relay/0.2"})
    try:
        with build_opener(NoRedirect()).open(req, timeout=25) as response:
            raw = response.read(MAX_BYTES + 1)
            if len(raw) > MAX_BYTES:
                raise UpstreamError("response_too_large")
            return decode(json.loads(raw))
    except HTTPError as e:
        raise UpstreamError("HTTP_" + str(e.code), retry_delay(e.headers.get("Retry-After"))) from None
    except UpstreamError:
        raise
    except Exception:
        raise UpstreamError("transport_or_schema_error") from None


class Collector:
    """One sequential upstream poller and atomic, read-only client snapshots."""
    def __init__(self, routes, mode="offline"):
        self.routes = routes
        self.mode = mode
        self.lock = threading.Lock()
        self.refresh_lock = threading.Lock()
        self.rows = []
        self.last_success = None
        self.last_attempt = None
        self.error = "not_started"
        self.requests = 0
        self.failures = 0

    def refresh(self, fetch, clock=time.time):
        """Preserve the last successful snapshot and honor backoff."""
        with self.refresh_lock:
            with self.lock:
                self.last_attempt = clock()
                self.requests += 1
            try:
                rows = fetch()
            except UpstreamError as e:
                with self.lock:
                    self.error = str(e)
                    self.failures += 1
                    return max(60, min(900, 60 * 2 ** min(self.failures - 1, 4)), e.retry,
                               900 if self.error in ("HTTP_401", "HTTP_403") else 0)
            with self.lock:
                self.rows = rows
                self.last_success = clock()
                self.error = None
                self.failures = 0
            return POLL

    def snapshot(self, stops=(), now=None):
        """Expose legacy relay fields without fabricating GPS or line names."""
        now = time.time() if now is None else now
        with self.lock:
            rows, last, err = self.rows, self.last_success, self.error
            health = dict(source="mot_siri", mode=self.mode, error=err, requests=self.requests,
                          failures=self.failures, last_success=stamp(last) if last is not None else None,
                          last_attempt=stamp(self.last_attempt) if self.last_attempt is not None else None)
        age = None if last is None else max(0, now - last)
        stale = err is not None or age is None or age > SNAPSHOT_FRESH
        health.update(snapshot_age_seconds=age, stale=stale, total_trips=len(rows),
                      mapped_trips=sum(r["line"] in self.routes for r in rows),
                      unknown_route_trips=sum(r["line"] not in self.routes for r in rows),
                      fresh_gps=0, old_gps=0, missing_gps=0)
        visits = []
        for row in rows:
            route = self.routes.get(row["line"])
            if not route:
                continue
            fix = epoch(row["fix"])
            gps_age = None if fix is None else now - fix
            has_gps = row["lat"] is not None and gps_age is not None and -5 <= gps_age <= EXPIRE
            fresh = has_gps and gps_age <= FRESH and not stale
            health["fresh_gps" if fresh else "old_gps" if has_gps else "missing_gps"] += 1
            if stale:
                continue
            for stop, (eta, _) in row["calls"].items():
                if stop not in stops or epoch(eta) < now - 30:
                    continue
                # The old client treats four-minute-old GPS as live. Do not send
                # stale coordinates to it. Keep ETA distinct from position.
                usable = fresh and epoch(row["departed"]) is not None
                visit = {k: v for k, v in row.items() if k != "calls"}
                visit.update(route, stop=stop, eta=eta, gps_fresh=fresh,
                             gps_age_seconds=gps_age, lat=row["lat"] if usable else None,
                             lon=row["lon"] if usable else None)
                visits.append(visit)
        return health, dict(at=stamp(now), visits=visits,
                            errors=[s + ": " + (err or "stale_snapshot") for s in stops] if stale else [],
                            stale=list(stops) if stale else [], source="mot_siri",
                            snapshot_age_seconds=age)


def config(env):
    """Fail closed when live mode is not explicitly and completely configured."""
    if env.get("SIRI_AUTHORIZED") != "yes":
        return None
    endpoint, key = env.get("SIRI_ENDPOINT", ""), env.get("SIRI_KEY", "")
    p = urlsplit(endpoint)
    if (not key or p.scheme != "https" or not p.hostname or p.username or p.password
            or p.query or p.fragment or not p.path.endswith("/2.8/json")):
        raise ValueError("approved HTTPS endpoint and key required")
    return endpoint, key


def serve(collector, port=8766):
    """Loopback-only relay and health API; no public ingress is enabled."""
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            p = urlsplit(self.path)
            q = parse_qs(p.query)
            if p.path == "/health":
                body, _ = collector.snapshot()
                body["version"] = VERSION
                status = 200
            elif p.path == "/" and len(q.get("stops", [])) == 1:
                stops = list(dict.fromkeys(q["stops"][0].split(",")))
                if not 1 <= len(stops) <= 8 or not all(STOP_CODE.fullmatch(s) for s in stops):
                    body, status = {"error": "up to 8 numeric stop codes"}, 400
                else:
                    health, body = collector.snapshot(stops)
                    status = 503 if health["stale"] else 200
            else:
                body, status = {"error": "use /health or /?stops=41650"}, 400
            raw = json.dumps(body, ensure_ascii=False, allow_nan=False).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def log_message(self, *args):
            """Avoid logging query strings."""
            pass
    ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()


VERSION = (ROOT / ".release-sha").read_text().strip() if (ROOT / ".release-sha").exists() else "development"


def main():
    """Start offline by default, or a single authorized sequential poller."""
    routes = load_routes(ROOT / "data.js")
    settings = config(os.environ)
    collector = Collector(routes, "authorized" if settings else "offline")
    if settings:
        def loop():
            while True:
                delay = collector.refresh(lambda: request_snapshot(*settings))
                print("SIRI:", collector.error or "ok", "next_delay_seconds:", delay, flush=True)
                time.sleep(delay)
        threading.Thread(target=loop, daemon=True).start()
    serve(collector)


if __name__ == "__main__":
    main()
