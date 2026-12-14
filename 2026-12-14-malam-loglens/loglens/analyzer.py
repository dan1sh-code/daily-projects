"""Mesin analisis LogLens: statistik trafik + deteksi pola mencurigakan.

Semua fungsi di modul ini murni (tidak membaca file, tidak mencetak),
sehingga mudah diuji dan dipakai ulang dari CLI maupun laporan HTML.
"""

from __future__ import annotations

import math
import re
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import datetime
from typing import Optional
from urllib.parse import unquote

from .parser import LogEntry

# Path yang hampir tidak pernah diminta pengunjung sah: target favorit
# scanner otomatis yang mencari file konfigurasi & panel admin.
SENSITIVE_PATH_PATTERNS = (
    r"/\.env", r"/\.git", r"/wp-admin", r"/wp-login", r"/xmlrpc\.php",
    r"/phpmyadmin", r"/\.aws", r"/config\.php", r"/backup", r"/\.sql",
    r"/actuator", r"/server-status", r"/cgi-bin", r"/etc/passwd",
    r"/\.ssh", r"/vendor/phpunit", r"/solr/", r"/manager/html",
)
_SENSITIVE_RE = re.compile("|".join(SENSITIVE_PATH_PATTERNS), re.IGNORECASE)

# Tanda serangan yang sering muncul di query string / path.
ATTACK_PATTERNS = {
    "SQL injection": re.compile(
        r"(union\s+select|or\s+1\s*=\s*1|'\s*or\s*'|sleep\(|benchmark\()", re.I),
    "XSS": re.compile(r"(<script|onerror\s*=|javascript:)", re.I),
    "Path traversal": re.compile(r"(\.\./|\.\.\\|%2e%2e)", re.I),
    "Command injection": re.compile(r"(;\s*(cat|ls|id|whoami|wget|curl)\b|\|\s*(cat|id)\b)", re.I),
}

SCANNER_USER_AGENTS = (
    "sqlmap", "nikto", "nmap", "masscan", "zgrab", "nuclei", "dirbuster",
    "gobuster", "hydra", "nessus", "acunetix", "wpscan", "python-requests",
    "go-http-client", "libwww-perl",
)

SEVERITY_POINTS = {"critical": 30, "high": 20, "medium": 10, "low": 4}


@dataclass
class Finding:
    """Satu temuan keamanan/operasional beserta bukti ringkasnya."""

    kind: str
    severity: str  # critical | high | medium | low
    title: str
    detail: str
    ip: Optional[str] = None
    count: int = 0
    examples: list[str] = field(default_factory=list)

    def to_dict(self) -> dict:
        return {
            "kind": self.kind,
            "severity": self.severity,
            "title": self.title,
            "detail": self.detail,
            "ip": self.ip,
            "count": self.count,
            "examples": self.examples,
        }


@dataclass
class Analysis:
    total: int
    skipped: int
    unique_ips: int
    total_bytes: int
    status_classes: dict[str, int]
    status_codes: list[tuple[int, int]]
    methods: list[tuple[str, int]]
    top_ips: list[tuple[str, int]]
    top_paths: list[tuple[str, int]]
    top_error_paths: list[tuple[str, int]]
    top_user_agents: list[tuple[str, int]]
    hourly: list[tuple[str, int, int]]  # (label jam, request, error)
    first_seen: Optional[datetime]
    last_seen: Optional[datetime]
    latency_ms: Optional[dict[str, float]]
    findings: list[Finding]
    risk_score: int

    @property
    def error_count(self) -> int:
        return self.status_classes.get("4xx", 0) + self.status_classes.get("5xx", 0)

    @property
    def error_rate(self) -> float:
        return (self.error_count / self.total * 100.0) if self.total else 0.0

    @property
    def risk_label(self) -> str:
        if self.risk_score >= 70:
            return "Tinggi"
        if self.risk_score >= 40:
            return "Sedang"
        if self.risk_score >= 15:
            return "Rendah"
        return "Minimal"


def percentile(values: list[float], pct: float) -> float:
    """Persentil dengan interpolasi linear (metode yang sama seperti NumPy default)."""
    if not values:
        raise ValueError("percentile dari daftar kosong")
    ordered = sorted(values)
    if len(ordered) == 1:
        return ordered[0]
    rank = (pct / 100.0) * (len(ordered) - 1)
    low = math.floor(rank)
    high = math.ceil(rank)
    if low == high:
        return ordered[int(rank)]
    weight = rank - low
    return ordered[low] * (1 - weight) + ordered[high] * weight


def human_bytes(num: int) -> str:
    value = float(num)
    for unit in ("B", "KB", "MB", "GB", "TB"):
        if value < 1024 or unit == "TB":
            return f"{value:.0f} {unit}" if unit == "B" else f"{value:.1f} {unit}"
        value /= 1024.0
    return f"{value:.1f} TB"


def filter_entries(
    entries: list[LogEntry],
    *,
    ip: Optional[str] = None,
    min_status: Optional[int] = None,
    path_contains: Optional[str] = None,
    method: Optional[str] = None,
) -> list[LogEntry]:
    """Filter sederhana untuk mode investigasi dari CLI."""
    result = entries
    if ip:
        result = [e for e in result if e.ip == ip]
    if min_status is not None:
        result = [e for e in result if e.status >= min_status]
    if path_contains:
        needle = path_contains.lower()
        result = [e for e in result if needle in e.path.lower()]
    if method:
        result = [e for e in result if e.method == method.upper()]
    return result


def _detect_findings(entries: list[LogEntry]) -> list[Finding]:
    findings: list[Finding] = []

    auth_failures: Counter[str] = Counter()
    not_found_paths: dict[str, set[str]] = defaultdict(set)
    sensitive_hits: dict[str, list[str]] = defaultdict(list)
    scanner_agents: dict[str, set[str]] = defaultdict(set)
    attack_hits: dict[str, list[str]] = defaultdict(list)
    server_errors_by_hour: Counter[str] = Counter()
    requests_by_ip: Counter[str] = Counter()
    errors_by_ip: Counter[str] = Counter()

    for entry in entries:
        requests_by_ip[entry.ip] += 1
        if entry.is_error:
            errors_by_ip[entry.ip] += 1
        if entry.status in (401, 403):
            auth_failures[entry.ip] += 1
        if entry.status == 404:
            not_found_paths[entry.ip].add(entry.clean_path)
        if _SENSITIVE_RE.search(entry.clean_path):
            sensitive_hits[entry.ip].append(entry.clean_path)
        ua_lower = entry.user_agent.lower()
        for marker in SCANNER_USER_AGENTS:
            if marker in ua_lower:
                scanner_agents[entry.ip].add(marker)
                break
        decoded = unquote(entry.path)
        for label, pattern in ATTACK_PATTERNS.items():
            if pattern.search(decoded):
                attack_hits[label].append(f"{entry.ip} {entry.method} {entry.path[:120]}")
                break
        if entry.status >= 500 and entry.timestamp is not None:
            server_errors_by_hour[entry.timestamp.strftime("%Y-%m-%d %H:00")] += 1

    # --- Brute force login: banyak 401/403 dari satu IP -------------------
    for ip, count in auth_failures.most_common():
        if count >= 10:
            findings.append(Finding(
                kind="brute_force",
                severity="critical" if count >= 50 else "high",
                title=f"Kemungkinan brute-force login dari {ip}",
                detail=f"{count} respons 401/403 dari satu IP. Periksa apakah ada "
                       f"login berhasil setelahnya dan pertimbangkan rate-limit / fail2ban.",
                ip=ip, count=count,
            ))

    # --- Probing direktori: banyak 404 ke path berbeda --------------------
    for ip, paths in sorted(not_found_paths.items(), key=lambda kv: -len(kv[1])):
        if len(paths) >= 15:
            findings.append(Finding(
                kind="directory_probing",
                severity="high" if len(paths) >= 50 else "medium",
                title=f"Pemindaian direktori (directory probing) dari {ip}",
                detail=f"{len(paths)} path berbeda menghasilkan 404 — pola khas "
                       f"tool enumerasi seperti gobuster/dirbuster.",
                ip=ip, count=len(paths), examples=sorted(paths)[:5],
            ))

    # --- Akses file sensitif ---------------------------------------------
    for ip, hits in sorted(sensitive_hits.items(), key=lambda kv: -len(kv[1])):
        findings.append(Finding(
            kind="sensitive_path",
            severity="high" if len(hits) >= 5 else "medium",
            title=f"Permintaan file/panel sensitif dari {ip}",
            detail=f"{len(hits)} permintaan ke path sensitif (mis. .env, wp-admin, "
                   f"phpmyadmin). Pastikan semuanya ditolak (403/404), bukan 200.",
            ip=ip, count=len(hits), examples=sorted(set(hits))[:5],
        ))

    # --- User-agent scanner ----------------------------------------------
    for ip, markers in sorted(scanner_agents.items()):
        findings.append(Finding(
            kind="scanner_ua",
            severity="medium",
            title=f"User-agent tool pemindai dari {ip}",
            detail=f"Terdeteksi penanda: {', '.join(sorted(markers))}.",
            ip=ip, count=requests_by_ip[ip],
        ))

    # --- Pola serangan di URL --------------------------------------------
    for label, hits in sorted(attack_hits.items(), key=lambda kv: -len(kv[1])):
        findings.append(Finding(
            kind="attack_pattern",
            severity="critical" if label in ("SQL injection", "Command injection") else "high",
            title=f"Pola {label} terdeteksi di URL",
            detail=f"{len(hits)} permintaan mengandung pola {label}. "
                   f"Verifikasi aplikasi menolaknya dan tidak ada yang berstatus 200 "
                   f"dengan respons tidak wajar.",
            count=len(hits), examples=hits[:5],
        ))

    # --- Lonjakan error 5xx per jam ---------------------------------------
    for hour, count in server_errors_by_hour.most_common(3):
        if count >= 20:
            findings.append(Finding(
                kind="server_error_spike",
                severity="high" if count >= 100 else "medium",
                title=f"Lonjakan error server pada {hour}",
                detail=f"{count} respons 5xx dalam satu jam. Korelasikan dengan "
                       f"deploy, kehabisan resource, atau dependensi yang tumbang.",
                count=count,
            ))

    # --- Satu IP mendominasi trafik ---------------------------------------
    total = len(entries)
    if total >= 100 and requests_by_ip:
        top_ip, top_count = requests_by_ip.most_common(1)[0]
        share = top_count / total * 100
        if share >= 40:
            findings.append(Finding(
                kind="traffic_dominance",
                severity="medium",
                title=f"Satu IP mendominasi trafik: {top_ip}",
                detail=f"{top_count} dari {total} request ({share:.0f}%). Bisa jadi "
                       f"bot, scraper, atau klien sah di balik NAT — perlu dicek.",
                ip=top_ip, count=top_count,
            ))

    # --- IP dengan rasio error sangat tinggi -------------------------------
    for ip, req_count in requests_by_ip.items():
        if req_count >= 30 and errors_by_ip[ip] / req_count >= 0.9:
            # Sudah dilaporkan sebagai brute-force/probing? Tetap berguna,
            # tapi hindari duplikat untuk IP yang sama.
            if any(f.ip == ip and f.kind in ("brute_force", "directory_probing")
                   for f in findings):
                continue
            findings.append(Finding(
                kind="high_error_ip",
                severity="low",
                title=f"Rasio error sangat tinggi dari {ip}",
                detail=f"{errors_by_ip[ip]} dari {req_count} request berakhir error "
                       f"({errors_by_ip[ip] / req_count * 100:.0f}%).",
                ip=ip, count=errors_by_ip[ip],
            ))

    order = {"critical": 0, "high": 1, "medium": 2, "low": 3}
    findings.sort(key=lambda f: (order[f.severity], -f.count))
    return findings


def analyze(entries: list[LogEntry], *, skipped: int = 0, top_n: int = 10) -> Analysis:
    status_classes: Counter[str] = Counter()
    status_codes: Counter[int] = Counter()
    methods: Counter[str] = Counter()
    ips: Counter[str] = Counter()
    paths: Counter[str] = Counter()
    error_paths: Counter[str] = Counter()
    agents: Counter[str] = Counter()
    hourly_map: dict[str, list[int]] = {}
    latencies: list[float] = []
    timestamps: list[datetime] = []
    total_bytes = 0

    for entry in entries:
        status_classes[entry.status_class] += 1
        status_codes[entry.status] += 1
        methods[entry.method] += 1
        ips[entry.ip] += 1
        paths[entry.clean_path] += 1
        if entry.is_error:
            error_paths[entry.clean_path] += 1
        if entry.user_agent not in ("-", ""):
            agents[entry.user_agent] += 1
        total_bytes += entry.bytes_sent
        if entry.response_ms is not None:
            latencies.append(entry.response_ms)
        if entry.timestamp is not None:
            timestamps.append(entry.timestamp)
            label = entry.timestamp.strftime("%Y-%m-%d %H:00")
            bucket = hourly_map.setdefault(label, [0, 0])
            bucket[0] += 1
            if entry.is_error:
                bucket[1] += 1

    latency = None
    if latencies:
        latency = {
            "count": float(len(latencies)),
            "avg": sum(latencies) / len(latencies),
            "p50": percentile(latencies, 50),
            "p95": percentile(latencies, 95),
            "p99": percentile(latencies, 99),
            "max": max(latencies),
        }

    findings = _detect_findings(entries)
    risk = min(100, sum(SEVERITY_POINTS[f.severity] for f in findings))

    return Analysis(
        total=len(entries),
        skipped=skipped,
        unique_ips=len(ips),
        total_bytes=total_bytes,
        status_classes=dict(sorted(status_classes.items())),
        status_codes=status_codes.most_common(),
        methods=methods.most_common(),
        top_ips=ips.most_common(top_n),
        top_paths=paths.most_common(top_n),
        top_error_paths=error_paths.most_common(top_n),
        top_user_agents=agents.most_common(5),
        hourly=[(label, v[0], v[1]) for label, v in sorted(hourly_map.items())],
        first_seen=min(timestamps) if timestamps else None,
        last_seen=max(timestamps) if timestamps else None,
        latency_ms=latency,
        findings=findings,
        risk_score=risk,
    )
