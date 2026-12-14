# 🔍 LogLens — Analyzer Log Server & Detektor Serangan

LogLens mengubah file log akses web yang mentah dan membosankan menjadi
laporan insiden yang bisa dibaca manusia: statistik trafik, latensi
p50/p95/p99, trafik per jam, **dan** temuan keamanan seperti brute-force
login, pemindaian direktori, pencarian file `.env`, sampai pola SQL
injection di URL — lengkap dengan skor risiko dan rekomendasi tindak lanjut.

Semuanya **offline, tanpa API key, tanpa dependensi eksternal** (cukup
Python 3.10+). Log servermu tidak pernah meninggalkan mesinmu.

## Masalah yang diselesaikan

Saat situs terasa lambat atau dicurigai diserang, file `access.log` berisi
ribuan baris yang sulit dibaca mata. Pertanyaan yang biasanya muncul:

- Siapa yang paling banyak mengakses, dan ke halaman apa?
- Apakah ada yang mencoba brute-force halaman login semalam?
- Error 5xx melonjak jam berapa, dan di endpoint apa?
- Latensi p95 kita sebenarnya berapa?

LogLens menjawabnya dalam hitungan detik, tanpa perlu memasang stack
ELK/Grafana yang berat hanya untuk triase awal.

## Fitur

- **Parser multi-format, deteksi otomatis**
  - Apache/Nginx *combined* dan *common*
  - Combined + waktu respons (`$request_time` detik, atau `rt=87ms`)
  - JSON lines (Nginx `log_format json`, Caddy, log aplikasi) dengan
    alias nama field yang umum (`remote_addr`, `body_bytes_sent`, …)
  - File terkompresi `.gz` dibaca langsung
  - Baris rusak tidak menghentikan program — dihitung dan dicontohkan
- **Statistik trafik**: total request, IP unik, data terkirim, kelas &
  kode status, method, IP/path/user-agent teratas, path error teratas,
  grafik trafik + error per jam, latensi rata-rata/p50/p95/p99/maks.
- **Deteksi pola mencurigakan** (dengan tingkat keparahan & bukti):
  - Brute-force login (≥10 respons 401/403 dari satu IP)
  - Pemindaian direktori (≥15 path 404 berbeda dari satu IP)
  - Permintaan file/panel sensitif (`.env`, `.git`, `wp-admin`,
    `phpmyadmin`, `.aws/credentials`, …)
  - User-agent tool pemindai (sqlmap, nikto, zgrab, nuclei, …)
  - Pola serangan di URL: SQL injection, XSS, path traversal,
    command injection (termasuk payload ter-encode)
  - Lonjakan error 5xx per jam, satu IP mendominasi trafik,
    IP dengan rasio error sangat tinggi
  - **Skor risiko 0–100** untuk triase cepat
- **Empat format laporan**: teks terminal bergrafik batang, HTML mandiri
  satu file (CSS inline, aman dibuka offline/dilampirkan ke tiket),
  JSON untuk diolah program lain, CSV daftar temuan.
- **Mode investigasi**: filter `--ip`, `--min-status`, `--path`, `--method`.
- **Mode CI/cron**: `--fail-on critical` membuat exit code 2 bila ada
  temuan parah — cocok untuk pemeriksaan log terjadwal.
- **Generator log contoh** deterministik berisi trafik normal + pola
  serangan realistis, untuk demo dan pengujian.

## Cara menjalankan

Tidak perlu instalasi; jalankan dari folder ini:

```bash
# Analisis log contoh yang disertakan
python3 -m loglens analyze examples/access.log

# Laporan HTML + JSON + CSV sekaligus
python3 -m loglens analyze examples/access.log \
    --html laporan.html --json laporan.json --csv temuan.csv

# Log sungguhan (termasuk .gz hasil logrotate)
python3 -m loglens analyze /var/log/nginx/access.log.1.gz --html laporan.html

# Investigasi satu IP yang mencurigakan
python3 -m loglens analyze access.log --ip 185.220.101.47 --min-status 400

# Buat log contoh sendiri (seed sama = hasil sama persis)
python3 -m loglens generate --output contoh.log --count 2000 --seed 7

# Untuk cron/CI: gagal bila ada temuan kritis
python3 -m loglens analyze access.log --quiet --fail-on critical
```

Atau pasang sebagai perintah `loglens` (opsional):

```bash
pip install .
loglens analyze examples/access.log
```

### Contoh keluaran (log contoh)

```
Total request   : 600
IP unik         : 64
Error (4xx+5xx) : 160 (26.7%)
Latensi (ms)    : rata-rata 460 · p50 334 · p95 890 · p99 3480
Skor risiko     : 100/100 (Tinggi)

Temuan (…):
  [KRITIS] Kemungkinan brute-force login dari 185.220.101.47
      64 respons 401/403 dari satu IP. Periksa apakah ada login
      berhasil setelahnya dan pertimbangkan rate-limit / fail2ban.
  [TINGGI] Pemindaian direktori (directory probing) dari 45.155.204.9
  [KRITIS] Pola SQL injection terdeteksi di URL
  …
```

## Cara menjalankan test

```bash
python3 -m unittest discover -s tests -v
```

31 unit test mencakup parser (combined/common/JSON/gzip/baris rusak),
statistik & persentil, setiap jenis deteksi, generator deterministik,
keempat format laporan (termasuk escaping HTML), dan CLI end-to-end.

## Struktur folder

```
2026-12-14-malam-loglens/
├── loglens/
│   ├── __init__.py     # API pustaka
│   ├── __main__.py     # python -m loglens
│   ├── parser.py       # parser combined/common/JSON + .gz
│   ├── analyzer.py     # statistik, persentil, deteksi temuan, skor risiko
│   ├── report.py       # render teks / HTML / JSON / CSV
│   ├── generator.py    # generator log contoh deterministik
│   └── cli.py          # argumen & perintah analyze/generate
├── tests/
│   ├── test_parser.py
│   ├── test_analyzer.py
│   └── test_report_cli.py
├── examples/
│   └── access.log      # 600 baris log contoh (trafik + serangan)
├── pyproject.toml
└── README.md
```

## Catatan & batasan

- Skor risiko dan temuan adalah **heuristik untuk triase**, bukan vonis.
  IP di balik NAT kantor/kampus bisa tampak "mendominasi"; selalu
  verifikasi sebelum memblokir.
- Deteksi serangan berbasis pola URL tidak menggantikan WAF/IDS sungguhan.
- Analisis saat ini memuat entri ke memori; untuk log multi-GB, saring
  dulu per hari atau gunakan `--min-status` pada potongan file.

## Ide pengembangan lanjutan

- Perbandingan dua periode (hari ini vs kemarin) & deteksi anomali statistik
- Geolokasi IP offline (database MaxMind lokal) dan peta negara asal
- Aturan deteksi kustom dari file konfigurasi (threshold per jenis temuan)
- Mode `watch` yang mengikuti file log secara langsung (tail -f)
- Ekspor daftar IP bermasalah dalam format fail2ban/iptables/nftables
- Dukungan format log lain: AWS ALB, Cloudflare Logpush, IIS W3C

## Lisensi

MIT — bebas dipakai, diubah, dan disebarluaskan.
