# NilaiKu — Gradebook & Simulator Target Nilai 🎓

Aplikasi web offline untuk mahasiswa yang ingin berhenti menebak-nebak:
*"UTS-ku 74, UAS harus dapat berapa biar tetap A?"*

NilaiKu mengelola nilai per komponen penilaian (tugas, kuis, praktikum, UTS,
UAS, proyek — bobot bebas asal total 100%), menghitung IP per semester dan IPK
berbobot SKS, lalu **menyelesaikan soal target secara matematis**: rata-rata
yang dibutuhkan di komponen tersisa, atau nilai spesifik di satu komponen
(mis. UAS) dengan asumsi untuk komponen kosong lainnya. Kalau target sudah
terkunci atau sudah tidak terjangkau, aplikasi mengatakannya apa adanya
beserta rentang nilai akhir yang masih mungkin.

Tanpa akun, tanpa API key, tanpa dependensi. Data tersimpan di
`localStorage` browser.

## Fitur

- **CRUD mata kuliah** dengan komponen penilaian dinamis: tambah/hapus
  komponen, preset (standar / berpraktikum / berproyek), indikator total
  bobot langsung, validasi total harus tepat 100% dan nilai 0–100.
  Komponen yang belum dinilai dibiarkan kosong — bukan dianggap 0.
- **Simulator target 🎯** — pilih mata kuliah + target huruf (A–C):
  - rata-rata yang dibutuhkan di semua komponen tersisa,
  - status *sudah terkunci* / *masih mungkin* / *tidak terjangkau*,
  - tabel "kalau fokus ke satu komponen": nilai yang dibutuhkan di tiap
    komponen kosong, dengan slider asumsi untuk komponen kosong lainnya,
  - bar rentang nilai akhir yang masih mungkin vs garis target.
- **IP & IPK berbobot SKS** — hanya dari mata kuliah yang nilainya lengkap,
  predikat (Cum Laude ≥ 3.51, Sangat Memuaskan, dst.), jarak menuju ambang
  cum laude, SKS selesai, dan daftar mata kuliah yang perlu perhatian
  (pace berjalan < C atau nilai akhir < C).
- **Visualisasi SVG tanpa library** — tren IP semester vs IPK kumulatif
  (dengan garis ambang cum laude 3.51) dan distribusi huruf A–E
  (jumlah mata kuliah + SKS), plus insight terkuat/terlemah.
- **Cari, filter, urut** — pencarian nama/kode, filter semester & status
  (berjalan/selesai), urut semester/nama/nilai/SKS.
- **Impor/ekspor** — CSV satu baris per komponen (lihat `sample-data.csv`),
  backup/restore JSON, data contoh 10 mata kuliah 3 semester untuk langsung
  dicoba. Impor divalidasi dan disanitasi; data lama hanya diganti setelah
  konfirmasi.
- **Skala huruf** umum PT Indonesia: A ≥85 (4.0) · AB ≥80 (3.5) · B ≥75 (3.0)
  · BC ≥70 (2.5) · C ≥65 (2.0) · D ≥50 (1.0) · E <50 (0).
- Responsif, keadaan kosong ditangani, ramah cetak.

## Cara menjalankan

Cukup buka `index.html` di browser, atau jalankan server statis:

```bash
python3 -m http.server 8000
# buka http://localhost:8000
```

## Cara menjalankan test

Logika inti (`js/core.js`) murni tanpa DOM dan diuji dengan test runner
bawaan Node (tanpa `npm install`):

```bash
npm test
# atau langsung:
node --test tests/core.test.js
```

16 unit test mencakup: batas skala huruf, nilai akhir berbobot, rentang
nilai yang mungkin, solver target (possible/secured/impossible/complete),
solver satu komponen dengan asumsi, validasi bobot & nilai, IP/IPK berbobot
SKS, statistik per semester + IPK kumulatif, distribusi & predikat, insight
berisiko, filter/urutan, round-trip CSV (termasuk nama ber-koma dan nilai
kosong), penolakan CSV rusak, sanitasi data impor, dan validitas data contoh.

## Struktur folder

```
2026-12-17-malam-nilaiku/
├── index.html          # struktur halaman + dialog tambah/edit
├── css/
│   └── styles.css      # tema, kartu, badge huruf, responsif, cetak
├── js/
│   ├── core.js         # logika murni: skala huruf, IP/IPK, solver target,
│   │                   #   validasi, insight, CSV, data contoh (UMD: browser + Node)
│   ├── charts.js       # grafik SVG tren IP/IPK & distribusi huruf
│   └── app.js          # UI: render, CRUD, simulator, filter, impor/ekspor,
│                       #   persistensi localStorage
├── tests/
│   └── core.test.js    # 16 unit test (node:test)
├── sample-data.csv     # contoh format impor CSV
└── package.json        # script test/start, tanpa dependensi
```

## Format CSV

Satu baris per komponen; baris dengan mata kuliah + kode + semester yang sama
digabung menjadi satu mata kuliah. Kolom `nilai` boleh kosong (belum dinilai):

```csv
mata_kuliah,kode,sks,semester,komponen,bobot,nilai
Sistem Basis Data,KOM202,3,2,Praktikum,30,93
Sistem Basis Data,KOM202,3,2,UAS,30,
```

## Ide pengembangan lanjutan

- Skala huruf yang bisa dikonfigurasi per kampus/fakultas.
- Mode "target IPK": solver lintas mata kuliah semester berjalan
  (kombinasi huruf minimum untuk mencapai IPK sasaran).
- Riwayat perubahan nilai + grafik pace per komponen.
- Ekspor transkrip PDF dan mode gelap.
- Sinkronisasi opsional (mis. file JSON di Drive) tanpa mengubah mode offline.
