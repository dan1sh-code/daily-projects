import sys
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from loglens.analyzer import analyze, filter_entries, human_bytes, percentile  # noqa: E402
from loglens.generator import generate_sample_lines  # noqa: E402
from loglens.parser import LogEntry, parse_lines  # noqa: E402

BASE = datetime(2026, 12, 14, 10, 0, tzinfo=timezone(timedelta(hours=7)))


def entry(ip="203.0.113.1", path="/", status=200, method="GET",
          ua="Mozilla/5.0", minutes=0, size=1000, rt=None):
    return LogEntry(ip=ip, timestamp=BASE + timedelta(minutes=minutes),
                    method=method, path=path, status=status,
                    bytes_sent=size, user_agent=ua, response_ms=rt)


class TestStatistics(unittest.TestCase):
    def test_percentile_interpolation(self):
        self.assertEqual(percentile([10.0], 95), 10.0)
        self.assertAlmostEqual(percentile([0.0, 100.0], 50), 50.0)
        self.assertAlmostEqual(percentile(list(range(101)), 95), 95.0)
        with self.assertRaises(ValueError):
            percentile([], 50)

    def test_human_bytes(self):
        self.assertEqual(human_bytes(512), "512 B")
        self.assertEqual(human_bytes(2048), "2.0 KB")
        self.assertEqual(human_bytes(5 * 1024 * 1024), "5.0 MB")

    def test_basic_aggregates(self):
        entries = [entry(path="/a"), entry(path="/a?x=1"), entry(path="/b", status=404),
                   entry(ip="203.0.113.2", path="/a", status=500, rt=900.0),
                   entry(rt=100.0)]
        result = analyze(entries, skipped=3)
        self.assertEqual(result.total, 5)
        self.assertEqual(result.skipped, 3)
        self.assertEqual(result.unique_ips, 2)
        self.assertEqual(result.status_classes, {"2xx": 3, "4xx": 1, "5xx": 1})
        self.assertEqual(result.top_paths[0], ("/a", 3))  # query string digabung
        self.assertEqual(result.error_count, 2)
        self.assertAlmostEqual(result.error_rate, 40.0)
        self.assertIsNotNone(result.latency_ms)
        self.assertEqual(result.latency_ms["max"], 900.0)

    def test_empty_input_is_safe(self):
        result = analyze([])
        self.assertEqual(result.total, 0)
        self.assertEqual(result.error_rate, 0.0)
        self.assertEqual(result.risk_score, 0)
        self.assertEqual(result.findings, [])


class TestFindings(unittest.TestCase):
    def kinds(self, entries):
        return {f.kind for f in analyze(entries).findings}

    def test_brute_force_detected(self):
        entries = [entry(ip="198.51.100.9", path="/login", status=401,
                         method="POST", minutes=i) for i in range(25)]
        entries += [entry(minutes=100 + i) for i in range(30)]
        result = analyze(entries)
        finding = next(f for f in result.findings if f.kind == "brute_force")
        self.assertEqual(finding.ip, "198.51.100.9")
        self.assertEqual(finding.count, 25)
        self.assertEqual(finding.severity, "high")

    def test_directory_probing_detected(self):
        entries = [entry(ip="198.51.100.10", path=f"/acak-{i}", status=404)
                   for i in range(20)]
        self.assertIn("directory_probing", self.kinds(entries))

    def test_sensitive_path_and_scanner_ua(self):
        entries = [entry(ip="198.51.100.11", path="/.env", status=403,
                         ua="sqlmap/1.8")]
        kinds = self.kinds(entries)
        self.assertIn("sensitive_path", kinds)
        self.assertIn("scanner_ua", kinds)

    def test_attack_patterns_in_url(self):
        entries = [
            entry(path="/produk?id=1%20UNION%20SELECT%20password%20FROM%20users",
                  status=403),
            entry(path="/unduh?file=../../etc/passwd", status=403),
        ]
        titles = [f.title for f in analyze(entries).findings
                  if f.kind == "attack_pattern"]
        self.assertTrue(any("SQL injection" in t for t in titles))
        self.assertTrue(any("Path traversal" in t for t in titles))

    def test_server_error_spike(self):
        entries = [entry(path="/api", status=502, minutes=i % 50)
                   for i in range(30)]
        self.assertIn("server_error_spike", self.kinds(entries))

    def test_clean_traffic_has_no_findings(self):
        entries = [entry(ip=f"203.0.113.{i % 20}", path="/", minutes=i)
                   for i in range(60)]
        result = analyze(entries)
        self.assertEqual(result.findings, [])
        self.assertEqual(result.risk_label, "Minimal")


class TestFilterAndGenerator(unittest.TestCase):
    def test_filter_entries(self):
        entries = [entry(ip="10.0.0.1", status=200),
                   entry(ip="10.0.0.2", status=500, path="/api/x", method="POST")]
        self.assertEqual(len(filter_entries(entries, ip="10.0.0.1")), 1)
        self.assertEqual(len(filter_entries(entries, min_status=400)), 1)
        self.assertEqual(len(filter_entries(entries, path_contains="API")), 1)
        self.assertEqual(len(filter_entries(entries, method="post")), 1)

    def test_generator_is_deterministic_and_parseable(self):
        first = generate_sample_lines(600, seed=7)
        second = generate_sample_lines(600, seed=7)
        self.assertEqual(first, second)
        parsed = parse_lines(first)
        self.assertEqual(parsed.skipped, 0)
        self.assertGreater(len(parsed.entries), 400)

    def test_sample_log_triggers_expected_findings(self):
        parsed = parse_lines(generate_sample_lines(600, seed=42))
        kinds = {f.kind for f in analyze(parsed.entries).findings}
        self.assertTrue(
            {"brute_force", "directory_probing", "sensitive_path",
             "attack_pattern", "server_error_spike"} <= kinds)


if __name__ == "__main__":
    unittest.main()
