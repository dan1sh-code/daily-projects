"""Generator log contoh yang deterministik untuk demo & pengujian.

Data yang dihasilkan meniru satu hari trafik situs kecil: pengunjung sah,
bot mesin pencari, lalu disisipi pola serangan yang realistis (brute-force
login, pemindaian direktori, pencarian file .env, percobaan SQL injection)
supaya laporan LogLens langsung menunjukkan temuan yang bermakna.
"""

from __future__ import annotations

import random
from datetime import datetime, timedelta, timezone

NORMAL_PATHS = [
    "/", "/index.html", "/tentang", "/produk", "/produk/sepatu-lari",
    "/produk/tas-ransel", "/blog", "/blog/tips-lari-pagi", "/kontak",
    "/assets/style.css", "/assets/app.js", "/assets/logo.png",
    "/api/produk", "/api/keranjang", "/login", "/daftar", "/favicon.ico",
    "/robots.txt", "/sitemap.xml",
]
BROWSERS = [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36",
    "Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 Safari/605.1.15",
]
PROBING_PATHS = [
    "/admin", "/administrator", "/backup.zip", "/db.sql", "/config.bak",
    "/old", "/test.php", "/shell.php", "/uploads", "/private",
    "/.env.bak", "/wp-config.php", "/debug", "/console", "/.svn/entries",
    "/api/v1/users", "/internal", "/staging", "/dev", "/.DS_Store",
]


def _format_line(ip: str, when: datetime, method: str, path: str,
                 status: int, size: int, ua: str, rt_seconds: float) -> str:
    stamp = when.strftime("%d/%b/%Y:%H:%M:%S +0700")
    return (f'{ip} - - [{stamp}] "{method} {path} HTTP/1.1" '
            f'{status} {size} "-" "{ua}" {rt_seconds:.3f}')


def generate_sample_lines(count: int = 600, *, seed: int = 42,
                          day: datetime | None = None) -> list[str]:
    """Hasilkan ``count`` baris log combined; seed sama = hasil sama persis."""
    rng = random.Random(seed)
    base = day or datetime(2026, 12, 14, tzinfo=timezone(timedelta(hours=7)))
    base = base.replace(hour=0, minute=0, second=0, microsecond=0)
    lines: list[tuple[datetime, str]] = []

    def add(when: datetime, ip: str, method: str, path: str,
            status: int, size: int, ua: str, rt: float) -> None:
        lines.append((when, _format_line(ip, when, method, path, status, size, ua, rt)))

    visitor_ips = [f"36.68.{rng.randint(1, 250)}.{rng.randint(1, 250)}"
                   for _ in range(60)]
    normal_target = max(50, count - 170)
    for _ in range(normal_target):
        # Trafik memuncak di jam kerja: bobot jam 8-21 lebih besar.
        hour = rng.choices(range(24),
                           weights=[1, 1, 1, 1, 1, 2, 3, 5, 8, 9, 9, 8,
                                    7, 8, 9, 9, 8, 7, 8, 9, 8, 6, 4, 2])[0]
        when = base + timedelta(hours=hour, minutes=rng.randint(0, 59),
                                seconds=rng.randint(0, 59))
        path = rng.choice(NORMAL_PATHS)
        status = rng.choices([200, 200, 200, 200, 304, 404, 500],
                             weights=[70, 10, 5, 5, 5, 4, 1])[0]
        method = "POST" if path in ("/login", "/daftar", "/api/keranjang") \
            and rng.random() < 0.6 else "GET"
        if method == "POST" and path == "/login":
            status = rng.choices([302, 401], weights=[85, 15])[0]
        add(when, rng.choice(visitor_ips), method, path, status,
            rng.randint(180, 48000), rng.choice(BROWSERS),
            round(rng.uniform(0.01, 0.9), 3))

    # Bot mesin pencari yang sah.
    for _ in range(30):
        when = base + timedelta(hours=rng.randint(0, 23),
                                minutes=rng.randint(0, 59))
        add(when, "66.249.66.1", "GET", rng.choice(NORMAL_PATHS), 200,
            rng.randint(500, 20000),
            "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
            round(rng.uniform(0.02, 0.3), 3))

    # --- Pola serangan yang disisipkan ------------------------------------
    brute_ip = "185.220.101.47"
    start = base + timedelta(hours=2, minutes=13)
    for i in range(64):  # brute-force login dini hari
        add(start + timedelta(seconds=i * 7), brute_ip, "POST", "/login",
            401, 512, "python-requests/2.32.3", round(rng.uniform(0.05, 0.2), 3))

    scanner_ip = "45.155.204.9"
    start = base + timedelta(hours=3, minutes=41)
    for i, path in enumerate(PROBING_PATHS * 2):  # pemindaian direktori
        add(start + timedelta(seconds=i * 3), scanner_ip, "GET", path,
            404, 153, "Mozilla/5.0 zgrab/0.x", round(rng.uniform(0.01, 0.08), 3))
    for i, path in enumerate(["/.env", "/.git/config", "/wp-admin/",
                              "/phpmyadmin/", "/.aws/credentials"]):
        add(start + timedelta(minutes=4, seconds=i * 5), scanner_ip, "GET",
            path, 403, 199, "Mozilla/5.0 zgrab/0.x", 0.03)

    sqli_ip = "193.32.162.88"
    start = base + timedelta(hours=15, minutes=7)
    for i, payload in enumerate([
            "/produk?id=1%20UNION%20SELECT%20password%20FROM%20users",
            "/cari?q=%27%20OR%201=1--",
            "/produk?id=1;cat%20/etc/passwd",
            "/komentar?isi=<script>alert(1)</script>",
            "/unduh?file=../../etc/passwd"]):
        add(start + timedelta(seconds=i * 19), sqli_ip, "GET", payload,
            403, 221, "sqlmap/1.8.4#stable (https://sqlmap.org)", 0.04)

    # Lonjakan 5xx saat "deploy bermasalah" pukul 20.
    for i in range(26):
        when = base + timedelta(hours=20, minutes=rng.randint(2, 38),
                                seconds=rng.randint(0, 59))
        add(when, rng.choice(visitor_ips), "GET", "/api/produk", 502,
            575, rng.choice(BROWSERS), round(rng.uniform(1.5, 4.0), 3))

    lines.sort(key=lambda item: item[0])
    return [line for _, line in lines]
