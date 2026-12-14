"""Parser untuk log akses web.

Mendukung tiga format yang paling sering ditemui di lapangan:

1. Apache/Nginx *combined*  : ``IP - user [waktu] "METHOD path HTTP/x" status bytes "referer" "UA"``
2. Apache/Nginx *common*    : sama seperti combined, tanpa referer & user-agent.
3. JSON lines               : satu objek JSON per baris (format umum log
   terstruktur dari Nginx ``log_format json``, Caddy, atau aplikasi sendiri).

Selain itu, format combined yang ditambah field waktu respons di akhir
(``... "UA" 0.123`` detik atau ``... "UA" rt=123ms``) juga dikenali,
karena banyak konfigurasi Nginx menambahkan ``$request_time`` di sana.

Baris yang tidak bisa diparse tidak membuat program berhenti: baris itu
dihitung sebagai *skipped* dan contohnya disimpan supaya pengguna tahu
format apa yang belum dikenali.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterable, Iterator, Optional

# 203.0.113.7 - frank [14/Dec/2026:19:00:01 +0700] "GET /index.html HTTP/1.1" 200 2326 "-" "Mozilla/5.0" 0.042
_COMBINED_RE = re.compile(
    r'^(?P<ip>\S+)\s+\S+\s+(?P<user>\S+)\s+'
    r'\[(?P<time>[^\]]+)\]\s+'
    r'"(?P<method>[A-Z]+)\s+(?P<path>\S+)(?:\s+HTTP/[\d.]+)?"\s+'
    r'(?P<status>\d{3})\s+(?P<bytes>\d+|-)' 
    r'(?:\s+"(?P<referer>[^"]*)"\s+"(?P<ua>[^"]*)")?'
    r'(?:\s+(?P<rt>rt=[\d.]+m?s|[\d.]+))?\s*$'
)

_TIME_FORMATS = (
    "%d/%b/%Y:%H:%M:%S %z",   # 14/Dec/2026:19:00:01 +0700
    "%d/%b/%Y:%H:%M:%S",      # tanpa zona waktu
    "%Y-%m-%dT%H:%M:%S%z",    # ISO-8601 ringkas
    "%Y-%m-%d %H:%M:%S",      # 2026-12-14 19:00:01
)


@dataclass(frozen=True)
class LogEntry:
    """Satu baris log akses yang sudah terstruktur."""

    ip: str
    timestamp: Optional[datetime]
    method: str
    path: str
    status: int
    bytes_sent: int = 0
    user: str = "-"
    referer: str = "-"
    user_agent: str = "-"
    response_ms: Optional[float] = None

    @property
    def status_class(self) -> str:
        return f"{self.status // 100}xx"

    @property
    def is_error(self) -> bool:
        return self.status >= 400

    @property
    def clean_path(self) -> str:
        """Path tanpa query string, untuk pengelompokan yang masuk akal."""
        return self.path.split("?", 1)[0] or "/"


@dataclass
class ParseResult:
    entries: list[LogEntry] = field(default_factory=list)
    skipped: int = 0
    skipped_examples: list[str] = field(default_factory=list)

    @property
    def total_lines(self) -> int:
        return len(self.entries) + self.skipped


def _parse_time(raw: str) -> Optional[datetime]:
    raw = raw.strip()
    for fmt in _TIME_FORMATS:
        try:
            return datetime.strptime(raw, fmt)
        except ValueError:
            continue
    # ISO-8601 dengan 'Z' atau offset bertanda titik dua: 2026-12-14T19:00:01+07:00
    try:
        return datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None


def _parse_response_ms(raw: Optional[str]) -> Optional[float]:
    if not raw:
        return None
    raw = raw.strip()
    try:
        if raw.startswith("rt="):
            value = raw[3:]
            if value.endswith("ms"):
                return float(value[:-2])
            if value.endswith("s"):
                return float(value[:-1]) * 1000.0
            return float(value)
        # Angka polos di akhir format combined dianggap detik ($request_time).
        return float(raw) * 1000.0
    except ValueError:
        return None


def parse_combined_line(line: str) -> Optional[LogEntry]:
    match = _COMBINED_RE.match(line.strip())
    if not match:
        return None
    parts = match.groupdict()
    return LogEntry(
        ip=parts["ip"],
        timestamp=_parse_time(parts["time"]),
        method=parts["method"],
        path=parts["path"],
        status=int(parts["status"]),
        bytes_sent=0 if parts["bytes"] == "-" else int(parts["bytes"]),
        user=parts["user"] or "-",
        referer=parts.get("referer") or "-",
        user_agent=parts.get("ua") or "-",
        response_ms=_parse_response_ms(parts.get("rt")),
    )


# Nama field JSON yang umum dipakai berbagai server/aplikasi.
_JSON_ALIASES = {
    "ip": ("ip", "remote_addr", "client_ip", "remote_ip", "host"),
    "method": ("method", "request_method", "verb"),
    "path": ("path", "uri", "request_uri", "url", "request"),
    "status": ("status", "status_code", "code", "response_status"),
    "bytes_sent": ("bytes_sent", "body_bytes_sent", "bytes", "size", "response_size"),
    "user_agent": ("user_agent", "http_user_agent", "ua", "agent"),
    "referer": ("referer", "referrer", "http_referer"),
    "user": ("user", "remote_user", "username"),
    "timestamp": ("timestamp", "time", "ts", "@timestamp", "datetime", "date"),
    "response_ms": ("response_ms", "request_time_ms", "duration_ms", "latency_ms"),
}


def _first_present(data: dict, names: Iterable[str]):
    for name in names:
        if name in data and data[name] not in (None, ""):
            return data[name]
    return None


def parse_json_line(line: str) -> Optional[LogEntry]:
    try:
        data = json.loads(line)
    except (ValueError, TypeError):
        return None
    if not isinstance(data, dict):
        return None

    status_raw = _first_present(data, _JSON_ALIASES["status"])
    path_raw = _first_present(data, _JSON_ALIASES["path"])
    if status_raw is None or path_raw is None:
        return None
    try:
        status = int(status_raw)
    except (TypeError, ValueError):
        return None

    # Field "request" gaya Nginx berisi "GET /path HTTP/1.1".
    method = str(_first_present(data, _JSON_ALIASES["method"]) or "GET").upper()
    path = str(path_raw)
    if " " in path and method == "GET":
        chunks = path.split()
        if len(chunks) >= 2 and chunks[0].isalpha():
            method, path = chunks[0].upper(), chunks[1]

    ts_raw = _first_present(data, _JSON_ALIASES["timestamp"])
    timestamp: Optional[datetime] = None
    if isinstance(ts_raw, (int, float)):
        # Epoch detik atau milidetik.
        seconds = ts_raw / 1000.0 if ts_raw > 10_000_000_000 else float(ts_raw)
        timestamp = datetime.fromtimestamp(seconds, tz=timezone.utc)
    elif ts_raw is not None:
        timestamp = _parse_time(str(ts_raw))

    bytes_raw = _first_present(data, _JSON_ALIASES["bytes_sent"])
    try:
        bytes_sent = int(bytes_raw) if bytes_raw is not None else 0
    except (TypeError, ValueError):
        bytes_sent = 0

    rt_raw = _first_present(data, _JSON_ALIASES["response_ms"])
    if rt_raw is None and "request_time" in data:
        try:
            rt_raw = float(data["request_time"]) * 1000.0  # detik -> ms
        except (TypeError, ValueError):
            rt_raw = None

    return LogEntry(
        ip=str(_first_present(data, _JSON_ALIASES["ip"]) or "-"),
        timestamp=timestamp,
        method=method,
        path=path,
        status=status,
        bytes_sent=bytes_sent,
        user=str(_first_present(data, _JSON_ALIASES["user"]) or "-"),
        referer=str(_first_present(data, _JSON_ALIASES["referer"]) or "-"),
        user_agent=str(_first_present(data, _JSON_ALIASES["user_agent"]) or "-"),
        response_ms=float(rt_raw) if rt_raw is not None else None,
    )


def parse_line(line: str) -> Optional[LogEntry]:
    """Parse satu baris; format dideteksi otomatis dari karakter pertamanya."""
    stripped = line.strip()
    if not stripped:
        return None
    if stripped.startswith("{"):
        return parse_json_line(stripped)
    return parse_combined_line(stripped)


def parse_lines(lines: Iterable[str], *, max_examples: int = 5) -> ParseResult:
    result = ParseResult()
    for line in lines:
        if not line.strip():
            continue
        entry = parse_line(line)
        if entry is None:
            result.skipped += 1
            if len(result.skipped_examples) < max_examples:
                result.skipped_examples.append(line.strip()[:200])
        else:
            result.entries.append(entry)
    return result


def iter_file_lines(path: str | Path) -> Iterator[str]:
    """Baca file log (termasuk .gz) baris demi baris tanpa memuat semuanya."""
    path = Path(path)
    if path.suffix == ".gz":
        import gzip

        with gzip.open(path, "rt", encoding="utf-8", errors="replace") as handle:
            yield from handle
    else:
        with path.open("r", encoding="utf-8", errors="replace") as handle:
            yield from handle


def parse_file(path: str | Path) -> ParseResult:
    return parse_lines(iter_file_lines(path))
