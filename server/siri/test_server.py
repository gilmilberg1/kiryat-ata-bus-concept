"""Offline regression tests for the SIRI staging relay and compatibility adapter."""
import unittest
from pathlib import Path
from server import Collector, decode, config, epoch, load_routes, UpstreamError, retry_delay

FIX = "2026-12-10T08:00:00Z"
NOW = epoch(FIX) + 20
ROUTES = {"123": {"line_name": "22", "dest": "קריית אתא"}}


def fixture():
    """Synthetic SIRI sample; no real data, key or endpoint."""
    return {"Siri": {"ServiceDelivery": {"StopMonitoringDelivery": [{"Status": True,
        "MonitoredStopVisit": [{"RecordedAtTime": FIX, "MonitoredVehicleJourney": {
            "LineRef": "123", "VehicleRef": "456", "OperatorRef": "3",
            "FramedVehicleJourneyRef": {"DataFrameRef": "2026-12-10", "DatedVehicleJourneyRef": "789"},
            "OriginAimedDepartureTime": "2026-12-10T07:50:00Z",
            "VehicleLocation": {"Latitude": 32.8, "Longitude": 35.1},
            "OnwardCalls": {"OnwardCall": [{"StopPointRef": "41650", "ExpectedArrivalTime": "2026-12-10T08:04:00Z"}]}
        }}]}]}}}


class RelayTests(unittest.TestCase):
    """Exercise the complete adapter without network access."""
    def setUp(self):
        self.c = Collector(ROUTES)
        self.c.refresh(lambda: decode(fixture()), clock=lambda: NOW)

    def test_contract(self):
        h, b = self.c.snapshot(["41650"], NOW)
        self.assertEqual(h["fresh_gps"], 1)
        self.assertFalse(h["stale"])
        self.assertEqual(len(b["visits"]), 1)
        v = b["visits"][0]
        for key in ("stop", "line", "line_name", "dest", "trip", "vehicle", "departed", "eta", "fix", "lat", "lon"):
            self.assertIn(key, v)
        self.assertEqual(v["line_name"], "22")
        self.assertEqual(v["lat"], 32.8)
        self.assertEqual(b["errors"], [])

    def test_old_gps_not_live(self):
        h, b = self.c.snapshot(["41650"], NOW + 40)
        self.assertEqual(h["old_gps"], 1)
        self.assertIsNone(b["visits"][0]["lat"])
        self.assertFalse(b["visits"][0]["gps_fresh"])

    def test_expired_snapshot(self):
        h, b = self.c.snapshot(["41650"], NOW + 76)
        self.assertTrue(h["stale"])
        self.assertEqual(b["visits"], [])
        self.assertTrue(b["errors"])

    def test_missing_fix(self):
        f = fixture()
        f["Siri"]["ServiceDelivery"]["StopMonitoringDelivery"][0]["MonitoredStopVisit"][0].pop("RecordedAtTime")
        self.assertIsNone(decode(f)[0]["lat"])

    def test_unknown_route(self):
        c = Collector({})
        c.refresh(lambda: decode(fixture()), clock=lambda: NOW)
        h, b = c.snapshot(["41650"], NOW)
        self.assertEqual(h["unknown_route_trips"], 1)
        self.assertEqual(b["visits"], [])

    def test_no_matching_stop(self):
        self.assertEqual(self.c.snapshot(["999"], NOW)[1]["visits"], [])

    def test_error_does_not_replace_snapshot(self):
        def fail():
            raise UpstreamError("HTTP_429", 180)
        self.assertEqual(self.c.refresh(fail, clock=lambda: NOW + 1), 180)
        h, b = self.c.snapshot(["41650"], NOW + 1)
        self.assertEqual(h["error"], "HTTP_429")
        self.assertEqual(h["last_success"], self.c.snapshot([], NOW)[0]["last_success"])
        self.assertEqual(h["total_trips"], 1)
        self.assertEqual(b["visits"], [])

    def test_unauthorized_backoff(self):
        def fail():
            raise UpstreamError("HTTP_403")
        self.assertGreaterEqual(self.c.refresh(fail), 900)

    def test_siri_failure(self):
        f = fixture()
        f["Siri"]["ServiceDelivery"]["StopMonitoringDelivery"][0]["Status"] = False
        with self.assertRaises(ValueError):
            decode(f)

    def test_deduplication(self):
        d = fixture()["Siri"]["ServiceDelivery"]["StopMonitoringDelivery"][0]
        d["MonitoredStopVisit"] *= 2
        self.assertEqual(len(decode({"Siri": {"ServiceDelivery": {"StopMonitoringDelivery": [d]}}})), 1)

    def test_config_offline(self):
        self.assertIsNone(config({}))
        self.assertIsNone(config({"SIRI_KEY": "example"}))
        with self.assertRaises(ValueError):
            config({"SIRI_AUTHORIZED": "yes", "SIRI_ENDPOINT": "http://example.invalid/2.8/json", "SIRI_KEY": "example"})

    def test_config_authorized(self):
        self.assertEqual(config({"SIRI_AUTHORIZED": "yes", "SIRI_ENDPOINT": "https://example.invalid/2.8/json", "SIRI_KEY": "example"}),
                         ("https://example.invalid/2.8/json", "example"))

    def test_retry_after(self):
        self.assertEqual(retry_delay("120"), 120)

    def test_real_route_mapping(self):
        routes = load_routes(Path(__file__).resolve().parents[2] / "data.js")
        self.assertGreater(len(routes), 1)

    def test_poll_interval(self):
        self.assertEqual(self.c.refresh(lambda: decode(fixture()), clock=lambda: NOW), 35)


if __name__ == "__main__":
    unittest.main()
