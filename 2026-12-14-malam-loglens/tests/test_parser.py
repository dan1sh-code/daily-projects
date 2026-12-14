import gzip
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from loglens.parser import parse_file, parse_line, parse_lines  # noqa: E402

COMBINED = (
    '203.0.113.7 - frank [14/Dec/2026:19:00:01 +0700] '
    '"GET /produk?id=3 HTTP/1.1" 200 2326 "https://google.com/" '
    '"Mozilla/5.0 Chrome/131.0" 0.042'
)
COMMON = '198.51.100.2 - - [14/Dec/2026:08:15:00 +0700] "POST /login HTTP/1.1" 401 512'
JSON_LINE = (
    '{"remote_addr":"192.0.2.9","time":"2026-12-14T10:00:00+07:00",'
    '"method":"GET","uri":"/api/produk","status":502,"body_bytes_sent":575,'
    '"http_user_agent":"curl/8.0","request_time":1.25}'
)


class TestCombinedParser(unittest.TestCase):
    def test_combined_with_response_time(self):
        entry = parse_line(COMBINED)
        self.assertIsNotNone(entry)
        self.assertEqual(entry.ip, "203.0.113.7")
        self.assertEqual(entry.user, "frank")
        self.assertEqual(entry.method, "GET")
        self.assertEqual(entry.path, "/produk?id=3")
        self.assertEqual(entry.clean_path, "/produk")
        self.assertEqual(entry.status, 200)
        self.assertEqual(entry.bytes_sent, 2326)
        self.assertAlmostEqual(entry.response_ms, 42.0)
        self.assertEqual(entry.timestamp.hour, 19)

    def test_common_format_without_agent(self):
        entry = parse_line(COMMON)
        self.assertIsNotNone(entry)
        self.assertEqual(entry.status, 401)
        self.assertEqual(entry.user_agent, "-")
        self.assertIsNone(entry.response_ms)
        self.assertTrue(entry.is_error)
        self.assertEqual(entry.status_class, "4xx")

    def test_rt_suffix_milliseconds(self):
        line = COMBINED.rsplit(" ", 1)[0] + " rt=87ms"
        entry = parse_line(line)
        self.assertAlmostEqual(entry.response_ms, 87.0)

    def test_dash_bytes_means_zero(self):
        line = COMMON.replace("401 512", "304 -")
        self.assertEqual(parse_line(line).bytes_sent, 0)


class TestJsonParser(unittest.TestCase):
    def test_nginx_json_aliases(self):
        entry = parse_line(JSON_LINE)
        self.assertIsNotNone(entry)
        self.assertEqual(entry.ip, "192.0.2.9")
        self.assertEqual(entry.status, 502)
        self.assertEqual(entry.bytes_sent, 575)
        self.assertAlmostEqual(entry.response_ms, 1250.0)

    def test_request_field_is_split(self):
        line = '{"ip":"10.0.0.1","request":"DELETE /api/item/4 HTTP/1.1","status":204}'
        entry = parse_line(line)
        self.assertEqual(entry.method, "DELETE")
        self.assertEqual(entry.path, "/api/item/4")

    def test_epoch_timestamp(self):
        line = '{"ip":"10.0.0.1","path":"/","status":200,"ts":1797220000}'
        entry = parse_line(line)
        self.assertIsNotNone(entry.timestamp)


class TestParseLines(unittest.TestCase):
    def test_invalid_lines_are_counted_not_fatal(self):
        result = parse_lines([COMBINED, "ini bukan log", "", COMMON, "{rusak"])
        self.assertEqual(len(result.entries), 2)
        self.assertEqual(result.skipped, 2)
        self.assertEqual(result.total_lines, 4)
        self.assertIn("ini bukan log", result.skipped_examples[0])

    def test_gzip_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "access.log.gz"
            with gzip.open(path, "wt", encoding="utf-8") as handle:
                handle.write(COMBINED + "\n" + COMMON + "\n")
            result = parse_file(path)
            self.assertEqual(len(result.entries), 2)


if __name__ == "__main__":
    unittest.main()
