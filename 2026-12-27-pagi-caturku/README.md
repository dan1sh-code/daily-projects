# CaturKu — Engine Catur & Puzzle Mate

Aplikasi catur offline yang dibangun dari nol tanpa dependensi: generator
langkah legal lengkap, engine pencarian minimax alpha-beta, mode dua pemain,
dan puzzle mate paksa yang diperiksa solver eksak. Bukan sekadar papan yang
bisa diklik — aturan catur sesungguhnya ditegakkan di setiap langkah, dan
kebenaran generatornya dibuktikan dengan angka perft referensi.

## Masalah yang diselesaikan

Banyak demo catur web hanya memindahkan bidak tanpa aturan (raja bisa
ditinggal skak, rokade menembus serangan, en passant pin tidak ditangani)
atau memakai library siap pakai sehingga tidak ada yang dipelajari. CaturKu
menunjukkan bahwa mesin catur yang benar bisa ditulis sendiri dalam
JavaScript murni: representasi papan, deteksi serangan, legalitas penuh,
evaluasi posisi, pencarian dengan pruning, sampai solver mate — semuanya
teruji unit test.

## Fitur

- **Generator langkah legal penuh** — rokade (termasuk larangan rokade saat
  skak / melewati petak diserang / ada bidak di antara), en passant
  (termasuk kasus pin en-passant yang membuka garis benteng ke raja),
  promosi empat bidak, deteksi skak, skakmat, stalemate, aturan 50 langkah,
  dan remis materi tidak cukup (termasuk K+B vs K+B gajah sewarna).
- **Perft terverifikasi** — posisi awal kedalaman 1/2/3 = 20/400/8.902;
  Kiwipete = 48/2.039/97.862; dua posisi referensi lain (en-passant/pin dan
  promosi/rokade) juga persis angka publikasinya.
- **Engine negamax alpha-beta** — quiescence search (hanya tangkapan) untuk
  menghindari horizon effect, pengurutan langkah MVV-LVA, skor mate yang
  menghargai mate tercepat, tiga tingkat kesulitan (kedalaman 1–3, level
  mudah sesekali memilih langkah suboptimal).
- **Evaluasi posisi** — materi + piece-square tables, tabel raja
  diinterpolasi antara pembukaan dan akhir permainan menurut fase materi.
- **Tiga mode** — lawan engine (pilih Putih/Hitam), dua pemain satu layar,
  dan puzzle mate (6 puzzle mate-dalam-1/2). Langkah puzzle diperiksa
  solver eksak: hanya langkah yang tetap memaksa mate yang diterima, dan
  lawan membalas dengan pertahanan paling alot.
- **Antarmuka lengkap** — klik bidak untuk melihat langkah legal (titik =
  jalan, cincin = tangkapan), sorotan langkah terakhir & raja skak, modal
  promosi, balik papan, urungkan (sepasang langkah vs engine), petunjuk
  engine dengan alternatif, bilah evaluasi sigmoid, bidak tertangkap +
  selisih materi, daftar langkah SAN, muat/salin FEN, salin PGN, statistik
  menang/kalah/remis/puzzle di localStorage.
- **SAN lengkap** — disambiguasi file/rank, tangkapan, promosi, rokade,
  akhiran `+`/`#`.

## Cara menjalankan

Tidak perlu build dan tidak perlu internet. Karena memakai ES modules,
sajikan folder ini lewat server statis lokal:

```bash
cd 2026-12-27-pagi-caturku
python3 -m http.server 8000
# buka http://localhost:8000
```

atau server statis lain apa pun (`npx serve`, Live Server, dll).

## Cara menjalankan test

Butuh Node.js ≥ 18 (test runner bawaan, tanpa `npm install`):

```bash
node --test tests/*.test.mjs
```

33 unit test mencakup: round-trip & validasi FEN, perft empat posisi
referensi, SAN (disambiguasi, rokade, promosi, mate), legalitas rokade dan
en passant (termasuk pin), skakmat/stalemate/aturan-50/materi, evaluasi,
pengurutan MVV-LVA, engine menemukan mate & tangkapan gratis, quiescence
menolak tangkapan beracun, validitas semua puzzle (mate paksa tepat dalam
jumlah langkahnya, tidak lebih cepat), dan permainan engine-vs-engine.

## Struktur folder

```
2026-12-27-pagi-caturku/
├── index.html          # kerangka halaman & panel kontrol
├── css/
│   └── style.css       # tema gelap, papan responsif, bilah evaluasi
├── js/
│   ├── engine.js       # papan, FEN, generator legal, SAN, status, perft
│   ├── search.js       # evaluasi PST, negamax alpha-beta, quiescence, solver mate
│   ├── puzzles.js      # 6 puzzle mate (diverifikasi solver di test)
│   └── app.js          # antarmuka: mode, klik papan, FEN/PGN, statistik
└── tests/
    ├── engine.test.mjs # 20 test aturan & perft
    └── search.test.mjs # 13 test evaluasi, pencarian, puzzle
```

State permainan immutable-ish: `applyMove` mengembalikan state baru sehingga
urungkan, pencarian, dan solver tidak pernah merusak posisi asal.

## Ide pengembangan lanjutan

- Transposition table + iterative deepening dengan batas waktu agar
  kedalaman 4–5 tetap responsif, plus killer moves/history heuristic.
- Buku pembukaan kecil (beberapa garis Italia/Spanyol/Sisilia) dan
  tablebase akhir permainan sederhana (K+Q vs K, K+R vs K).
- Deteksi remis pengulangan tiga kali dan klaim remis 50 langkah manual.
- Drag-and-drop bidak, animasi langkah engine, dan bunyi langkah WebAudio.
- Mode analisis: tampilkan garis utama (principal variation) beberapa
  langkah ke depan dan grafik evaluasi sepanjang permainan.
- Impor PGN untuk memutar ulang permainan dari luar.
