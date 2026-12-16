# GitPulse — Analyzer Profil GitHub

Profil GitHub adalah portofolio pertama yang dilihat recruiter dan kolaborator,
tapi GitHub sendiri tidak memberi tahu repo mana yang terlihat sehat, mana yang
basi, dan apa yang harus diperbaiki. **GitPulse** mengambil data publik sebuah
akun dari API GitHub (tanpa token/API key) lalu mengubahnya jadi skor, grafik,
dan daftar perbaikan yang konkret — langsung di browser, tanpa backend.

## Fitur

- **Analisis live tanpa API key** — masukkan username, `@username`, atau URL
  profil; GitPulse mengambil profil + maks. 300 repo publik terakhir dari
  `api.github.com`. Rate-limit (±60 request/jam) ditangani dengan pesan jelas
  berisi jam reset, lalu otomatis menawarkan data contoh.
- **Skor kesehatan repo (0–100, grade A–E)** — bintang & fork (skala log),
  kesegaran push, deskripsi, topik, homepage, lisensi, bahasa; repo arsip
  dipotong separuh. Tiap repo disertai catatan perbaikan spesifik.
- **Skor profil** — kualitas repo (40), dampak bintang/follower (25),
  konsistensi push 90 hari (20), kelengkapan profil & keragaman bahasa (15),
  divisualkan sebagai donut + bar rincian.
- **Bahasa dominan berbobot** — campuran ukuran repo (70%) dan jumlah repo
  (30%) agar satu repo raksasa tidak mendominasi; fork & arsip dikeluarkan.
- **Aktivitas 12 bulan** — grafik batang jumlah repo yang di-push per bulan.
- **Insight portofolio otomatis** — repo tanpa deskripsi/lisensi, repo basi
  >1 tahun, dominasi fork, bio kosong, kandidat pin dari repo terkuat.
- **Banding dua akun** — tabel 10 metrik dengan pemenang per metrik
  (termasuk metrik "lebih kecil lebih baik" seperti repo basi).
- **Tabel repo lengkap** — cari nama/deskripsi/topik, filter bahasa,
  tampil/sembunyi fork & arsip, urut skor/bintang/push/nama/ukuran.
- **Ekspor/impor** — snapshot JSON (bisa diimpor lagi untuk mode offline)
  dan CSV repo dengan skor & grade untuk diolah di spreadsheet.
- **Data contoh fiktif** dan **riwayat pencarian** (localStorage) agar demo
  tetap jalan tanpa internet.

## Cara menjalankan

Tidak ada dependensi dan tidak perlu build. Cukup sajikan folder ini:

```bash
python3 -m http.server 8000
# buka http://localhost:8000
```

atau `npm start`. Membuka `index.html` langsung juga bisa untuk data contoh;
fetch API live membutuhkan halaman disajikan lewat http(s) di sebagian browser.

## Cara menjalankan test

```bash
npm test          # node --test tests/core.test.js — 18 unit test
```

Test mencakup parsing username/URL, skor repo & grade, statistik bahasa
berbobot, ember aktivitas, ringkasan, skor profil, insight, filter/urutan
repo, perbandingan akun, quoting CSV, round-trip snapshot, dan riwayat.

## Struktur folder

```
2026-12-16-malam-gitpulse/
├── index.html          # scaffold halaman: pencarian, dasbor, tabel repo
├── css/styles.css      # tema gelap ala GitHub, responsif
├── js/
│   ├── core.js         # logika murni (skor, statistik, insight, CSV, snapshot)
│   ├── sample.js       # data contoh fiktif untuk mode offline
│   └── app.js          # fetch API publik, render, grafik canvas, ekspor/impor
├── tests/core.test.js  # 18 unit test logika inti (node --test)
└── package.json
```

`core.js` ditulis sebagai modul UMD: dipakai browser sebagai
`window.GitPulseCore` dan diimpor langsung oleh test Node, jadi logika yang
diuji persis sama dengan yang berjalan di halaman.

## Catatan & batasan

- Hanya data **publik**; repo privat tidak terlihat tanpa token (sengaja —
  tidak ada kredensial yang diminta atau disimpan).
- Maks. 300 repo push terakhir per akun agar hemat kuota API.
- Skor adalah heuristik portofolio, bukan penilaian resmi GitHub.

## Ide pengembangan lanjutan

- Token opsional (disimpan hanya di memori tab) untuk batas API lebih tinggi.
- Tren skor dari snapshot berkala + grafik perubahan antar-ekspor.
- Analisis bahasa per byte dari endpoint `/languages` untuk repo teratas.
- Kartu ringkasan yang bisa diunduh sebagai gambar untuk dibagikan.
