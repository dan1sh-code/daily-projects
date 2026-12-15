# SubnetLab — Visualizer Subnet & Perencana VLSM 🧮

Merancang pengalamatan IPv4 itu rawan salah kalau dikerjakan manual: salah satu bit saja,
network/broadcast/rentang host ikut bergeser dan konfigurasi router gagal. SubnetLab adalah
lab subnetting **offline** di browser untuk mahasiswa jaringan dan admin lab: hitung subnet,
lihat bit network/host-nya, pecah jaringan, lalu alokasikan kebutuhan tiap segmen dengan
**VLSM** — lengkap dengan sisa ruang bebas dan ekspor CSV untuk laporan praktikum.

Tanpa API key, tanpa dependensi, tanpa build step. Data segmen dan riwayat tersimpan di
`localStorage` browser.

## Fitur

### 🧮 Kalkulator Subnet
- Input fleksibel: `192.168.10.77/26`, `192.168.1.10 255.255.255.192`, atau IP polos (= /32).
- Hasil lengkap: network, broadcast, host pertama/terakhir, netmask, wildcard mask,
  total alamat, host usable, kelas IP, dan ruang alamat (privat RFC 1918, loopback,
  link-local, CGNAT, dokumentasi, publik…).
- Penanganan benar untuk kasus khusus `/31` (point-to-point RFC 3021, 2 host usable),
  `/32` (host route), dan `/0`; peringatan bila input adalah alamat network/broadcast.
- **Visualisasi bit** per oktet: bit network vs host diwarnai berbeda dengan garis batas
  prefix, plus address bar yang menunjukkan posisi IP di dalam bloknya.
- Slider prefix 0–32 untuk eksplorasi, contoh cepat, tombol salin per nilai, dan
  riwayat 12 perhitungan terakhir (persisten).

### ✂️ Pecah Subnet
- Pecah jaringan induk ke prefix baru, atau sebutkan jumlah subnet yang dibutuhkan
  (prefix dihitung otomatis dari bit yang dipinjam).
- Tabel semua subnet (CIDR, rentang host, broadcast, host usable) dengan batas aman
  256 baris tampilan dan info total sebenarnya, plus **ekspor CSV**.

### 🗂️ Perencana VLSM
- CRUD segmen kebutuhan (nama + jumlah host), tersimpan otomatis; contoh kampus
  sekali klik (Lab 60, Kelas 30, Wi-Fi Tamu 25, Dosen 14, Server 6, link router 2).
- Alokasi klasik terbesar-dulu dengan blok terkecil yang muat dan alamat selaras
  (*aligned*), sehingga tidak ada tumpang tindih dan pemborosan minimal.
- Bar visual pemakaian blok induk per segmen, utilisasi & sisa host tiap segmen,
  dan **sisa ruang bebas didekomposisi jadi blok CIDR** yang masih bisa dipakai.
- Error yang jelas bila blok induk tidak cukup (menyebut segmen dan sisa ruangnya),
  ekspor CSV, dan salin ringkasan teks siap tempel ke laporan.

### 🎯 Kuis Latihan
- Soal subnetting acak 3 level (mudah /24–/30, sedang /16–/30, sulit /8–/30):
  network, broadcast, host pertama/terakhir, jumlah host usable, netmask.
- Skor, akurasi, streak & streak terbaik persisten; pembahasan tiap soal;
  jawaban angka menerima pemisah ribuan (`1.022`).

## Cara Menjalankan

Karena memakai ES modules, sajikan lewat server statis lokal (bukan `file://`):

```bash
cd 2026-12-15-pagi-subnetlab
python3 -m http.server 8000
# buka http://localhost:8000
```

atau `npm start` (perintah yang sama). Tidak ada yang perlu di-install.

## Cara Menjalankan Test

Butuh Node.js ≥ 18 (test runner bawaan, tanpa dependensi):

```bash
npm test
# setara: node --test tests/ip.test.js tests/vlsm-quiz.test.js
```

28 unit test mencakup: parsing/validasi IPv4 & CIDR, mask kontigu, analisis /0–/32
termasuk /31–/32, kelas & scope alamat, `contains`/`overlaps`/`summarize`,
pemecahan subnet, alokasi VLSM (alignment, anti-tumpang-tindih, blok tidak cukup),
dekomposisi ruang bebas, CSV/ringkasan, dan generator kuis deterministik (seeded RNG).

## Struktur Folder

```
2026-12-15-pagi-subnetlab/
├── index.html          # halaman utama (4 tab fitur)
├── css/styles.css      # tema gelap responsif
├── js/
│   ├── ip.js           # logika inti IPv4 murni (parse, analisis, split, summarize)
│   ├── vlsm.js         # perencana VLSM, ruang bebas, CSV, ringkasan
│   ├── quiz.js         # generator soal seeded + skor
│   └── app.js          # pengikat UI + localStorage
├── tests/
│   ├── ip.test.js
│   └── vlsm-quiz.test.js
└── package.json        # script test/start, type: module
```

Logika inti (`ip.js`, `vlsm.js`, `quiz.js`) bebas DOM sehingga bisa dipakai ulang
di CLI atau backend Node apa pun.

## Ide Pengembangan Lanjutan

- Dukungan IPv6 (prefix, kompresi `::`, subnetting /64) dengan BigInt.
- Mode supernetting/agregasi banyak rute sekaligus (bukan hanya dua alamat).
- Impor kebutuhan VLSM dari CSV dan cetak laporan PDF.
- Diagram pohon subnet (binary trie) interaktif untuk visualisasi pemecahan.
- Kuis mode ujian: timer, 20 soal, dan rekap per tipe soal yang sering salah.
