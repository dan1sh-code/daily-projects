import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from loglens.analyzer import analyze  # noqa: E402
from loglens.cli import main  # noqa: E402
from loglens.generator import generate_sample_lines  # noqa: E402
from loglens.parser import parse_lines  # noqa: E402
from loglens.report import (  # noqa: E402
    analysis_to_dict,
    render_findings_csv,
    render_html,
    render_json,
    render_text,
)


def sample_analysis():
    parsed = parse_lines(generate_sample_lines(600, seed=42))
    return analyze(parsed.entries, skipped=parsed.skipped)


class TestReports(unittest.TestCase):
    def test_text_report_mentions_findings_and_risk(self):
        text = render_text(sample_analysis(), source="access.log")
        self.assertIn("LogLens", text)
        self.assertIn("Skor risiko", text)
        self.assertIn("brute-force", text)

    def test_json_report_is_valid_and_complete(self):
        data = json.loads(render_json(sample_analysis(), source="access.log"))
        self.assertEqual(data["source"], "access.log")
        self.assertGreater(data["total_requests"], 400)
        self.assertTrue(data["findings"])
        self.assertIn("latency_ms", data)
        self.assertIn("hourly", data)

    def test_csv_has_header_and_rows(self):
        csv_text = render_findings_csv(sample_analysis())
        lines = csv_text.strip().splitlines()
        self.assertTrue(lines[0].startswith("severity,kind,title"))
        self.assertGreater(len(lines), 3)

    def test_html_is_self_contained_and_escaped(self):
        html_text = render_html(sample_analysis(), source="<script>x</script>")
        self.assertIn("<!DOCTYPE html>", html_text)
        self.assertNotIn("<script>x</script>", html_text)  # harus ter-escape
        self.assertIn("&lt;script&gt;", html_text)
        self.assertNotIn("http://", html_text.split("<style>")[0])

    def test_dict_roundtrip_keys(self):
        data = analysis_to_dict(sample_analysis())
        for key in ("risk_score", "status_classes", "top_ips", "findings"):
            self.assertIn(key, data)


class TestCli(unittest.TestCase):
    def test_generate_then_analyze_end_to_end(self):
        with tempfile.TemporaryDirectory() as tmp:
            log = Path(tmp) / "contoh.log"
            html_out = Path(tmp) / "laporan.html"
            json_out = Path(tmp) / "laporan.json"
            self.assertEqual(main(["generate", "-o", str(log),
                                   "--count", "600", "--seed", "42"]), 0)
            self.assertTrue(log.is_file())
            code = main(["analyze", str(log), "--quiet",
                         "--html", str(html_out), "--json", str(json_out)])
            self.assertEqual(code, 0)
            self.assertIn("LogLens", html_out.read_text(encoding="utf-8"))
            self.assertGreater(json.loads(json_out.read_text())["total_requests"], 0)

    def test_fail_on_critical_returns_2(self):
        with tempfile.TemporaryDirectory() as tmp:
            log = Path(tmp) / "contoh.log"
            main(["generate", "-o", str(log), "--seed", "42"])
            self.assertEqual(
                main(["analyze", str(log), "--quiet", "--fail-on", "critical"]), 2)

    def test_missing_file_returns_1(self):
        self.assertEqual(main(["analyze", "/tidak/ada/access.log"]), 1)

    def test_filter_by_ip(self):
        with tempfile.TemporaryDirectory() as tmp:
            log = Path(tmp) / "contoh.log"
            main(["generate", "-o", str(log), "--seed", "42"])
            code = main(["analyze", str(log), "--quiet",
                         "--ip", "185.220.101.47", "--min-status", "400"])
            self.assertEqual(code, 0)


if __name__ == "__main__":
    unittest.main()
